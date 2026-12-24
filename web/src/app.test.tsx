import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Receipt } from "@receipt-scanner/shared";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { routes } from "./routes";
import { SessionProvider } from "./session";

const receipt: Receipt = {
  id: "r1",
  status: "needs_review",
  merchant: "Albert",
  purchasedOn: "2026-12-01",
  currency: "EUR",
  total: 5000,
  items: [
    { name: "Bread", quantity: 1, amount: 3990, category: "groceries" },
    { name: "Milk", quantity: 2, amount: 2010, category: "groceries" },
  ],
  warnings: ["The date was hard to read"],
  rawText: "ALBERT\nBREAD 39,90",
  createdAt: "2026-12-01T10:00:00Z",
};

type Handler = (body: unknown) => [status: number, json?: unknown];
let handlers: Record<string, Handler>;
let calls: { key: string; body: unknown }[];

beforeEach(() => {
  calls = [];
  handlers = {
    "GET /api/auth/me": () => [200, { user: { id: "u1", email: "me@example.com" } }],
    "POST /api/receipts": () => [201, { receipt }],
    "GET /api/receipts/r1": () => [200, { receipt }],
    "GET /api/receipts": () => [200, { receipts: [] }],
    "PUT /api/receipts/r1": (body) => [200, { receipt: { ...receipt, ...(body as object), status: "confirmed" } }],
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const key = `${init.method ?? "GET"} ${url.split("?")[0]}`;
    const body = typeof init.body === "string" ? JSON.parse(init.body) : init.body;
    calls.push({ key, body });
    const [status, json] = handlers[key]?.(body) ?? [404, { error: "Not found" }];
    return new Response(json === undefined ? null : JSON.stringify(json), { status });
  });
  vi.stubGlobal("scrollTo", () => {});
  URL.createObjectURL = () => "blob:preview";
  URL.revokeObjectURL = () => {};
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<SessionProvider><RouterProvider router={router} /></SessionProvider>);
  return router;
}

const photo = () => new File(["x"], "receipt.jpg", { type: "image/jpeg" });

it("uploads a photo, corrects the scan and confirms it", async () => {
  const user = userEvent.setup();
  const router = open("/upload");
  await user.upload(await screen.findByLabelText("Receipt image"), photo());
  await user.click(screen.getByRole("button", { name: "Scan receipt" }));

  expect(await screen.findByRole("heading", { name: "Check the receipt" })).toBeTruthy();
  expect(calls.find((c) => c.key === "POST /api/receipts")?.body).toBeInstanceOf(FormData);
  expect(screen.getByText("The date was hard to read")).toBeTruthy();
  expect(screen.getByText(/add up to €60\.00, total says €50\.00/)).toBeTruthy();

  await user.click(screen.getByRole("button", { name: "Add item" }));
  await user.keyboard("Discount");
  await user.type(screen.getByLabelText("Item 3 amount"), "-10,00");
  expect(screen.getByText(/add up to €50\.00, same as the total/)).toBeTruthy();

  await user.click(screen.getByRole("button", { name: "Confirm receipt" }));
  expect(await screen.findByText("Receipt from Albert confirmed.")).toBeTruthy();
  expect(router.state.location.search).toBe("?month=2026-12");
  expect(calls.find((c) => c.key.startsWith("PUT"))?.body).toEqual({
    merchant: "Albert",
    purchasedOn: "2026-12-01",
    currency: "EUR",
    total: 5000,
    items: [...receipt.items, { name: "Discount", quantity: 1, amount: -1000, category: "other" }],
  });
});

it("explains a scan without text and lets the person try again", async () => {
  handlers["POST /api/receipts"] = () => [422, { error: "no text" }];
  const user = userEvent.setup();
  open("/upload");
  await user.upload(await screen.findByLabelText("Receipt image"), photo());
  await user.click(screen.getByRole("button", { name: "Scan receipt" }));
  expect((await screen.findByRole("alert")).textContent).toMatch(/No text found/);
  expect(screen.getByRole("button", { name: "Scan receipt" })).toBeTruthy();
});

it("won't save an unclear amount", async () => {
  const user = userEvent.setup();
  open("/receipts/r1");
  const amount = await screen.findByLabelText("Item 1 amount");
  await user.clear(amount);
  await user.type(amount, "1,234");
  await user.click(screen.getByRole("button", { name: "Confirm receipt" }));
  expect(amount.getAttribute("aria-invalid")).toBe("true");
  expect(calls.some((c) => c.key.startsWith("PUT"))).toBe(false);
});

it("warns before leaving with unsaved changes", async () => {
  const user = userEvent.setup();
  const router = open("/receipts/r1");
  await user.type(await screen.findByLabelText("Shop"), " Praha");
  await user.click(screen.getByRole("link", { name: "Receipts" }));
  const dialog = await screen.findByRole("alertdialog");
  expect(router.state.location.pathname).toBe("/receipts/r1");
  await user.click(within(dialog).getByRole("button", { name: "Discard changes" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/receipts"));
});

it("sends an expired session to login", async () => {
  handlers["GET /api/receipts"] = () => [401, { error: "Not logged in" }];
  const router = open("/receipts");
  expect(await screen.findByRole("heading", { name: "Log in" })).toBeTruthy();
  expect(router.state.location.pathname).toBe("/login");
  expect(screen.getByText(/session ended/)).toBeTruthy();
});
