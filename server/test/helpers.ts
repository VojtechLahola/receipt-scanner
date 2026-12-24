import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Receipt, ReceiptInput } from "@receipt-scanner/shared";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { type AppOptions, buildApp } from "../src/app.js";
import { createPool } from "../src/db.js";
import { runMigrations } from "../src/migrate.js";
import type { ScanReceipt, ScanResult } from "../src/scan.types.js";

const databaseUrl =
  process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/receipt_scanner_test";

export const scanResult: ScanResult = {
  merchant: "Albert",
  purchasedOn: "2026-03-01",
  currency: "CZK",
  total: 5000,
  items: [
    { name: "Rohlík", quantity: 10, amount: 3000, category: "groceries" },
    { name: "Mléko", quantity: 0.5, amount: 2000, category: "groceries" },
  ],
  warnings: [],
  rawText: "ALBERT\nRohlík 30,00",
};

const itemsMismatch = (input: ReceiptInput) =>
  input.items.reduce((sum, item) => sum + item.amount, 0) === input.total ? [] : ["mismatch"];

export async function startTestApp(options: Partial<AppOptions> = {}) {
  const pool = createPool(databaseUrl);
  await runMigrations(pool);
  await pool.query("TRUNCATE users CASCADE");
  const uploadDir = await mkdtemp(path.join(tmpdir(), "receipts-"));

  // Tests can replace `scanner.scan` to control what the "OCR" returns.
  const scanner: { scan: ScanReceipt } = { scan: async () => scanResult };
  const app = await buildApp({
    pool,
    uploadDir,
    scanReceipt: (image) => scanner.scan(image),
    validateReceipt: itemsMismatch,
    rateLimits: { auth: 1000, upload: 1000 },
    ...options,
  });

  return {
    app,
    pool,
    scanner,
    storedFiles: () => readdir(uploadDir),
    async stop() {
      await app.close();
      await pool.end();
      await rm(uploadDir, { recursive: true, force: true });
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof startTestApp>>;

/** Registers a user and returns a function that sends requests with their cookie. */
export async function signUp(app: FastifyInstance, email: string) {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: { email, password: "correct horse" },
  });
  const sid = response.cookies.find((cookie) => cookie.name === "sid")!.value;
  return (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object | FormData) =>
    app.inject({ method, url, cookies: { sid }, ...(payload && { payload }) });
}

export type Client = Awaited<ReturnType<typeof signUp>>;

export const testPhoto = () =>
  sharp({ create: { width: 60, height: 40, channels: 3, background: "white" } }).jpeg().toBuffer();

export function fileForm(content: Buffer, type = "image/jpeg", field = "file"): FormData {
  const form = new FormData();
  form.append(field, new Blob([new Uint8Array(content)], { type }), "../../evil.jpg");
  return form;
}

export async function uploadReceipt(client: Client): Promise<Receipt> {
  const response = await client("POST", "/api/receipts", fileForm(await testPhoto()));
  if (response.statusCode !== 201) throw new Error(`Upload failed: ${response.body}`);
  return response.json().receipt;
}

export async function confirmedReceipt(client: Client, changes: Partial<ReceiptInput>): Promise<Receipt> {
  const { id } = await uploadReceipt(client);
  const { merchant, purchasedOn, currency, total, items } = { ...scanResult, ...changes };
  const response = await client("PUT", `/api/receipts/${id}`, { merchant, purchasedOn, currency, total, items });
  if (response.statusCode !== 200) throw new Error(`Confirm failed: ${response.body}`);
  return response.json().receipt;
}
