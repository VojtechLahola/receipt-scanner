/*
 * Purchase dates are plain calendar dates. They are formatted at UTC midnight in UTC,
 * so a receipt from the 1st never shows as the 31st for someone west of Greenwich.
 */
function utcDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

function format(date: Date, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(date);
}

function split(value: string): [number, number, number] {
  const [year = 1970, month = 1, day = 1] = value.split("-").map(Number);
  return [year, month, day];
}

/** "2026-12-01" becomes "1 Dec 2026". */
export function formatDate(date: string): string {
  return format(utcDate(...split(date)), { day: "numeric", month: "short", year: "numeric" });
}

/** "2026-12" becomes "December 2026". */
export function formatMonth(month: string): string {
  return format(utcDate(...split(month)), { month: "long", year: "numeric" });
}

/** "2026-12" becomes "Dec". */
export function formatMonthShort(month: string): string {
  return format(utcDate(...split(month)), { month: "short" });
}

export function currentMonth(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(month: string, by: number): string {
  const [year, value] = split(month);
  return utcDate(year, value + by, 1).toISOString().slice(0, 7);
}

export function isMonth(value: string | null): value is string {
  return value !== null && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}
