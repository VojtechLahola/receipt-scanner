import type { Category, ReceiptItem, Stats } from "@receipt-scanner/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type Client, confirmedReceipt, signUp, startTestApp, type TestApp, uploadReceipt } from "./helpers.js";

let t: TestApp;
let client: Client;

const item = (amount: number, category: Category): ReceiptItem => ({ name: "x", quantity: 1, amount, category });

beforeAll(async () => {
  t = await startTestApp();
  client = await signUp(t.app, "stats@example.com");
  const currency = "CZK";
  await confirmedReceipt(client, {
    merchant: "Albert", purchasedOn: "2026-03-01", currency, total: 900,
    items: [item(1000, "groceries"), item(-200, "groceries"), item(100, "drinks")],
  });
  // The items add up to 400, so 100 is unexplained.
  await confirmedReceipt(client, {
    merchant: "Albert", purchasedOn: "2026-03-31", currency, total: 500, items: [item(400, "drinks")],
  });
  await confirmedReceipt(client, {
    merchant: "Dr. Max", purchasedOn: "2026-03-10", currency, total: null, items: [item(2000, "health")],
  });
  await confirmedReceipt(client, { purchasedOn: "2025-12-31", currency, total: 700, items: [] });
  await confirmedReceipt(client, { purchasedOn: "2025-09-30", currency, total: 1, items: [] });
  await confirmedReceipt(client, { purchasedOn: "2026-03-05", currency: "EUR", total: 77, items: [] });
  await uploadReceipt(client); // 2026-03-01, but not confirmed

  const other = await signUp(t.app, "other@example.com");
  await confirmedReceipt(other, { purchasedOn: "2026-03-01", currency });
});
afterAll(() => t.stop());

const stats = async (query: string): Promise<Stats> => (await client("GET", `/api/stats${query}`)).json().stats;

test("adds up one month of confirmed receipts in the most used currency", async () => {
  const result = await stats("?month=2026-03");
  expect(result).toEqual({
    currency: "CZK",
    total: 3400,
    receiptCount: 3,
    byCategory: [
      { category: "health", amount: 2000 },
      { category: "groceries", amount: 800 },
      { category: "drinks", amount: 500 },
      { category: "other", amount: 100 },
    ],
    byMonth: [
      { month: "2025-10", amount: 0 },
      { month: "2025-11", amount: 0 },
      { month: "2025-12", amount: 700 },
      { month: "2026-01", amount: 0 },
      { month: "2026-02", amount: 0 },
      { month: "2026-03", amount: 3400 },
    ],
    topMerchants: [
      { merchant: "Dr. Max", amount: 2000, count: 1 },
      { merchant: "Albert", amount: 1400, count: 2 },
    ],
  });
  expect(result.byCategory.reduce((sum, c) => sum + c.amount, 0)).toBe(result.total);
});

test("another currency is counted separately", async () => {
  expect(await stats("?month=2026-03&currency=EUR")).toMatchObject({
    currency: "EUR", total: 77, receiptCount: 1, byCategory: [{ category: "other", amount: 77 }],
  });
});

test("the month defaults to the current one, and a new user gets zeros", async () => {
  const newcomer = await signUp(t.app, "new@example.com");
  const result = (await newcomer("GET", "/api/stats")).json().stats;
  expect(result).toMatchObject({ currency: "CZK", total: 0, receiptCount: 0, byCategory: [], topMerchants: [] });
  expect(result.byMonth).toHaveLength(6);
  expect(result.byMonth[5].month).toBe(new Date().toISOString().slice(0, 7));
});

test("rejects bad parameters", async () => {
  expect((await client("GET", "/api/stats?month=march")).statusCode).toBe(400);
  expect((await client("GET", "/api/stats?currency=koruna")).statusCode).toBe(400);
});
