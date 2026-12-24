import type { Category } from "@receipt-scanner/shared";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import {
  type Client, confirmedReceipt, fileForm, scanResult, signUp, startTestApp, type TestApp, testPhoto, uploadReceipt,
} from "./helpers.js";

let t: TestApp;
let alice: Client;
let bob: Client;

beforeAll(async () => {
  t = await startTestApp();
  alice = await signUp(t.app, "alice@example.com");
  bob = await signUp(t.app, "bob@example.com");
});
afterAll(() => t.stop());
beforeEach(() => {
  t.scanner.scan = async () => scanResult;
});

const { warnings: _warnings, rawText: _rawText, ...input } = scanResult;

test("upload stores the scan for review", async () => {
  const receipt = await uploadReceipt(alice);
  expect(receipt).toEqual({
    ...scanResult,
    id: expect.any(String),
    status: "needs_review",
    createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
  });
  expect((await alice("GET", `/api/receipts/${receipt.id}`)).json()).toEqual({ receipt });
});

test("the scanner gets the original, the stored image is upright, small and without metadata", async () => {
  const original = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: "red" } })
    .withExif({ IFD0: { Make: "Phone" }, IFD3: { GPSLatitude: "49/1 13/1 0/1" } })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();
  expect((await sharp(original).metadata()).exif).toBeDefined();
  let scanned: Buffer | undefined;
  t.scanner.scan = async (image) => {
    scanned = image;
    return scanResult;
  };

  const { receipt } = (await alice("POST", "/api/receipts", fileForm(original))).json();
  expect(scanned?.equals(original)).toBe(true);

  const image = await alice("GET", `/api/receipts/${receipt.id}/image`);
  expect(image.headers).toMatchObject({
    "content-type": "image/jpeg",
    "x-content-type-options": "nosniff",
    "cache-control": expect.stringContaining("private"),
  });
  const metadata = await sharp(image.rawPayload).metadata();
  expect(metadata).toMatchObject({ format: "jpeg", width: 1000, height: 2000 });
  expect(metadata.exif).toBeUndefined();
  expect(metadata.orientation).toBeUndefined();
});

test("bad uploads are rejected and leave no file behind", async () => {
  const before = await t.storedFiles();
  const photo = await testPhoto();
  const upload = async (form: FormData) => (await alice("POST", "/api/receipts", form)).statusCode;

  // The header says JPEG in all of these; the bytes decide.
  expect(await upload(fileForm(Buffer.from("<script>alert(1)</script>")))).toBe(415);
  expect(await upload(fileForm(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')))).toBe(415);
  expect(await upload(fileForm(await sharp(photo).gif().toBuffer()))).toBe(415);
  expect(await upload(fileForm(photo.subarray(0, photo.length / 2)))).toBe(415);
  expect(await upload(fileForm(Buffer.alloc(10 * 1024 * 1024 + 1)))).toBe(413);
  expect(await upload(fileForm(photo, "image/jpeg", "other"))).toBe(400);
  expect((await alice("POST", "/api/receipts", { file: "x" })).statusCode).toBe(415);

  t.scanner.scan = async () => {
    throw Object.assign(new Error("nothing"), { code: "NO_TEXT" });
  };
  expect(await upload(fileForm(photo))).toBe(422);

  // This passes the scan and fails in the database, after the file was written.
  t.scanner.scan = async () => ({
    ...scanResult,
    items: [{ ...scanResult.items[0]!, category: "not a category" as Category }],
  });
  const failed = await alice("POST", "/api/receipts", fileForm(photo));
  expect(failed.statusCode).toBe(500);
  expect(failed.body).not.toContain("category");

  expect(await t.storedFiles()).toEqual(before);
});

test("accepts a large PNG even when it is called a JPEG", async () => {
  const noise = { type: "gaussian", mean: 128, sigma: 60 } as const;
  const png = await sharp({ create: { width: 1200, height: 1200, channels: 3, background: "white", noise } })
    .png()
    .toBuffer();
  expect(png.length).toBeGreaterThan(2 * 1024 * 1024);
  expect((await alice("POST", "/api/receipts", fileForm(png))).statusCode).toBe(201);
});

test("unusable OCR values are cut down instead of failing the upload", async () => {
  t.scanner.scan = async () => ({
    ...scanResult,
    merchant: "x\0".repeat(500),
    purchasedOn: "2026-02-31",
    total: 9_999_999_999,
    items: Array.from({ length: 300 }, () => ({ ...scanResult.items[0]!, quantity: 0 })),
  });
  const receipt = await uploadReceipt(alice);
  expect(receipt.merchant).toBe("x".repeat(200));
  expect(receipt).toMatchObject({ purchasedOn: null, total: null });
  expect(receipt.items).toHaveLength(200);
  expect(receipt.items[0]!.quantity).toBe(1);
});

test("another user can't see, change or delete a receipt", async () => {
  const receipt = await uploadReceipt(alice);
  const url = `/api/receipts/${receipt.id}`;

  expect((await bob("GET", url)).statusCode).toBe(404);
  expect((await bob("GET", `${url}/image`)).statusCode).toBe(404);
  expect((await bob("PUT", url, input)).statusCode).toBe(404);
  expect((await bob("DELETE", url)).statusCode).toBe(404);
  expect((await bob("GET", "/api/receipts")).json()).toEqual({ receipts: [] });

  expect((await alice("GET", url)).json()).toEqual({ receipt });
  expect((await alice("GET", `${url}/image`)).statusCode).toBe(200);
});

test("saving replaces the items, recomputes warnings and confirms", async () => {
  const { id } = await uploadReceipt(alice);
  const edited = {
    merchant: " Lidl ",
    purchasedOn: "2024-02-29",
    currency: "EUR",
    total: 900,
    items: [
      { name: "Chléb", quantity: 1, amount: 1000, category: "groceries" },
      { name: "Sleva", quantity: 1, amount: -200, category: "groceries" },
    ],
  };
  const { receipt } = (await alice("PUT", `/api/receipts/${id}`, edited)).json();
  expect(receipt).toMatchObject({ ...edited, merchant: "Lidl", status: "confirmed", warnings: ["mismatch"] });
  expect(receipt.items).toHaveLength(2);

  const fixed = (await alice("PUT", `/api/receipts/${id}`, { ...edited, total: 800 })).json().receipt;
  expect(fixed.warnings).toEqual([]);
});

test("invalid edits are rejected and change nothing", async () => {
  const receipt = await uploadReceipt(alice);
  const url = `/api/receipts/${receipt.id}`;
  const item = input.items[0]!;
  const invalid = [
    { ...input, purchasedOn: "2026-02-30" },
    { ...input, currency: "Kč" },
    { ...input, total: 12.5 },
    { ...input, total: 1e12 },
    { ...input, merchant: "x".repeat(201) },
    { ...input, items: Array(201).fill(item) },
    { ...input, items: [{ ...item, category: "toys" }] },
    { ...input, items: [{ ...item, name: " " }] },
    { ...input, items: undefined },
  ];
  for (const body of invalid) {
    const response = await alice("PUT", url, body);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: expect.any(String) });
  }
  expect((await alice("GET", url)).json()).toEqual({ receipt });
});

test("deleting a receipt deletes its image", async () => {
  const before = await t.storedFiles();
  const { id } = await uploadReceipt(alice);
  expect(await t.storedFiles()).toHaveLength(before.length + 1);

  expect((await alice("DELETE", `/api/receipts/${id}`)).statusCode).toBe(204);
  expect(await t.storedFiles()).toEqual(before);
  expect((await alice("GET", `/api/receipts/${id}`)).statusCode).toBe(404);
  expect((await alice("DELETE", "/api/receipts/not-an-id")).statusCode).toBe(404);
});

test("the month filter uses the purchase date, or the upload date without one", async () => {
  const carol = await signUp(t.app, "carol@example.com");
  const first = await confirmedReceipt(carol, { purchasedOn: "2025-05-01" });
  const last = await confirmedReceipt(carol, { purchasedOn: "2025-05-31" });
  await confirmedReceipt(carol, { purchasedOn: "2025-06-01" });
  const undated = await confirmedReceipt(carol, { purchasedOn: null });

  const list = async (month: string) => (await carol("GET", `/api/receipts?month=${month}`)).json().receipts;
  const may = await list("2025-05");
  expect(may.map((r: { id: string }) => r.id)).toEqual([last.id, first.id]);
  expect(may[0]).toMatchObject({ purchasedOn: "2025-05-31", itemCount: 2 });
  expect(may[0]).not.toHaveProperty("rawText");
  expect((await list(undated.createdAt.slice(0, 7)))[0].id).toBe(undated.id);
  expect((await carol("GET", "/api/receipts?month=2025-13")).statusCode).toBe(400);
});

test("uploads are rate limited per user", async () => {
  const limited = await startTestApp({ rateLimits: { auth: 10, upload: 1 } });
  try {
    const dan = await signUp(limited.app, "dan@example.com");
    const eva = await signUp(limited.app, "eva@example.com");
    await uploadReceipt(dan);
    expect((await dan("POST", "/api/receipts", fileForm(await testPhoto()))).statusCode).toBe(429);
    await uploadReceipt(eva);
  } finally {
    await limited.stop();
  }
});
