import type { Category, Receipt, ReceiptInput } from "@receipt-scanner/shared";
import { minorToInput, parseMoney, parseQuantity } from "./money";

export interface ItemRow { key: number; name: string; quantity: string; amount: string; category: Category }
export interface ReceiptForm { merchant: string; purchasedOn: string; currency: string; total: string; items: ItemRow[] }

let nextKey = 1;

export function emptyRow(): ItemRow {
  return { key: nextKey++, name: "", quantity: "1", amount: "", category: "other" };
}

export function toForm(receipt: Receipt): ReceiptForm {
  return {
    merchant: receipt.merchant ?? "",
    purchasedOn: receipt.purchasedOn ?? "",
    currency: receipt.currency,
    total: minorToInput(receipt.total),
    items: receipt.items.map((item) => ({
      key: nextKey++,
      name: item.name,
      quantity: String(item.quantity),
      amount: minorToInput(item.amount),
      category: item.category,
    })),
  };
}

export type SumCheck =
  | { state: "invalid" }
  | { state: "no-total"; sum: number }
  | { state: "match"; sum: number }
  | { state: "mismatch"; sum: number; total: number };

/** Compares the item rows with the total while the person is still typing. */
export function checkSum(form: Pick<ReceiptForm, "items" | "total">): SumCheck {
  let sum = 0;
  for (const row of form.items) {
    const amount = parseMoney(row.amount);
    if (amount === null) return { state: "invalid" };
    sum += amount;
  }
  const total = parseMoney(form.total);
  if (total === null) return { state: "no-total", sum };
  return total === sum ? { state: "match", sum } : { state: "mismatch", sum, total };
}

/** Error messages keyed by field id, e.g. "total" or "amount-12". */
export type FormErrors = Record<string, string>;

export function validate(form: ReceiptForm): { input: ReceiptInput; errors: null } | { input: null; errors: FormErrors } {
  const errors: FormErrors = {};
  const merchant = form.merchant.trim();
  if (!merchant) errors["merchant"] = "Enter the shop's name.";
  if (!form.purchasedOn) errors["purchasedOn"] = "Enter the date of purchase.";

  const total = parseMoney(form.total);
  if (total === null) errors["total"] = "Enter the total, for example 49,90.";

  const items = form.items.map((row) => {
    const name = row.name.trim();
    const quantity = parseQuantity(row.quantity);
    const amount = parseMoney(row.amount);
    if (!name) errors[`name-${row.key}`] = "Enter a name.";
    if (quantity === null) errors[`quantity-${row.key}`] = "Enter a number above 0.";
    if (amount === null) errors[`amount-${row.key}`] = "Enter an amount, for example 49,90.";
    return { name, quantity: quantity ?? 1, amount: amount ?? 0, category: row.category };
  });

  if (Object.keys(errors).length > 0) return { input: null, errors };
  return { input: { merchant, purchasedOn: form.purchasedOn, currency: form.currency, total, items }, errors: null };
}
