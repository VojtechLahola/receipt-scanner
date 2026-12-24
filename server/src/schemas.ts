import type { Category, ReceiptInput } from "@receipt-scanner/shared";
import { z } from "zod";
import { HttpError } from "./errors.js";
import type { ScanResult } from "./scan.types.js";

const MAX_ITEMS = 200;
const MAX_NAME_LENGTH = 200;
const MAX_RAW_TEXT_LENGTH = 50_000;
const MAX_AMOUNT = 1_000_000_000; // fits a Postgres integer
const MAX_QUANTITY = 100_000;

const CATEGORIES = [
  "groceries", "drinks", "household", "drugstore", "restaurant",
  "clothing", "electronics", "transport", "health", "other",
] as const satisfies readonly Category[];

// Postgres text can't contain NUL characters.
const removeNul = (text: string) => text.replaceAll("\0", "");

const nameText = z.string().transform((text) => removeNul(text).trim());
const amount = z.number().int().min(-MAX_AMOUNT).max(MAX_AMOUNT);
const total = amount.nullable();
const purchasedOn = z.iso
  .date()
  .refine((date) => date >= "1970-01-01", "must be 1970 or later")
  .nullable();
const quantity = z.number().positive().max(MAX_QUANTITY);
const currency = z.string().regex(/^[A-Z]{3}$/, "must be a 3-letter code such as CZK");
const month = z.string().regex(/^(19|20)\d{2}-(0[1-9]|1[0-2])$/, "must look like 2026-01");

export const receiptInputSchema = z.object({
  merchant: nameText
    .pipe(z.string().max(MAX_NAME_LENGTH))
    .transform((name) => name || null)
    .nullable(),
  purchasedOn,
  currency,
  total,
  items: z
    .array(
      z.object({
        name: nameText.pipe(z.string().min(1).max(MAX_NAME_LENGTH)),
        quantity,
        amount,
        category: z.enum(CATEGORIES),
      }),
    )
    .max(MAX_ITEMS),
}) satisfies z.ZodType<ReceiptInput>;

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(8).max(200),
});

// Looser than registration: anything that can't be an account is just a failed login.
export const loginSchema = z.object({
  email: z.string().max(1000).transform((email) => removeNul(email).trim().toLowerCase()),
  password: z.string().max(1000),
});

export const listQuerySchema = z.object({ month: month.optional() });
export const statsQuerySchema = z.object({ month: month.optional(), currency: currency.optional() });

export const isUuid = (value: string) => z.guid().safeParse(value).success;

export function parseInput<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = issue?.path.join(".");
  const message = issue?.message ?? "Invalid input";
  throw new HttpError(400, field ? `${field}: ${message}` : message);
}

/** OCR output is unpredictable, so cut it down to what the user is also allowed to save. */
export function limitScanResult(scan: ScanResult): ScanResult {
  return {
    merchant: scan.merchant && (removeNul(scan.merchant).trim().slice(0, MAX_NAME_LENGTH) || null),
    purchasedOn: purchasedOn.safeParse(scan.purchasedOn).data ?? null,
    currency: currency.safeParse(scan.currency).data ?? "CZK",
    total: total.safeParse(scan.total).data ?? null,
    items: scan.items
      .filter((item) => amount.safeParse(item.amount).success)
      .slice(0, MAX_ITEMS)
      .map((item) => ({
        ...item,
        name: removeNul(item.name).trim().slice(0, MAX_NAME_LENGTH) || "?",
        quantity: quantity.safeParse(item.quantity).data ?? 1,
      })),
    warnings: scan.warnings.map(removeNul),
    rawText: removeNul(scan.rawText).slice(0, MAX_RAW_TEXT_LENGTH),
  };
}
