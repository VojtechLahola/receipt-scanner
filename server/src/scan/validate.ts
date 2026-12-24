import type { ReceiptInput } from "@receipt-scanner/shared";

/** Human-readable problems with (possibly hand-edited) receipt data. Empty when all is well. */
export function validateReceipt(input: ReceiptInput): string[] {
  const warnings: string[] = [];
  const itemsSum = input.items.reduce((sum, item) => sum + item.amount, 0);

  if (!input.merchant?.trim()) warnings.push("The shop name is missing");
  if (!input.purchasedOn) warnings.push("The purchase date is missing");
  else if (input.purchasedOn > latestDateOnEarth()) warnings.push(`The purchase date ${input.purchasedOn} is in the future`);
  if (input.total === null) warnings.push("The total is missing");
  if (input.items.length === 0) warnings.push("No items were found");
  else if (input.total !== null && itemsSum !== input.total) {
    warnings.push(`Items add up to ${format(itemsSum)}, but the total says ${format(input.total)}`);
  }
  return warnings;
}

/** The server may run in UTC, so accept a date that is already "today" in some time zone. */
function latestDateOnEarth(): string {
  const FOURTEEN_HOURS_MS = 14 * 60 * 60 * 1000;
  return new Date(Date.now() + FOURTEEN_HOURS_MS).toISOString().slice(0, 10);
}

function format(minorUnits: number): string {
  return (minorUnits / 100).toFixed(2);
}
