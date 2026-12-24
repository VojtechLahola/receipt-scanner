const LOCALE = "en-GB";

function formatter(currency: string, options: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  const base: Intl.NumberFormatOptions = { minimumFractionDigits: 2, maximumFractionDigits: 2, ...options };
  try {
    return new Intl.NumberFormat(LOCALE, { ...base, style: "currency", currency, currencyDisplay: "narrowSymbol" });
  } catch {
    // OCR or an older record can hold something that is not a currency code.
    return new Intl.NumberFormat(LOCALE, base);
  }
}

/** Formats integer minor units: 4990 CZK becomes "Kč 49.90". */
export function formatMoney(minor: number, currency: string): string {
  return formatter(currency).format(minor / 100);
}

/** Short form for tight spots such as chart columns: "Kč 12.3K". */
export function formatMoneyShort(minor: number, currency: string): string {
  return formatter(currency, { notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(minor / 100);
}

/** Splits an amount so the whole and the fraction can be set at different sizes. */
export function moneyParts(minor: number, currency: string): { symbol: string; whole: string; fraction: string } {
  const parts = formatter(currency).formatToParts(minor / 100);
  const pick = (...types: string[]) => parts.filter((p) => types.includes(p.type)).map((p) => p.value).join("");
  return { symbol: pick("currency"), whole: pick("minusSign", "integer", "group"), fraction: pick("fraction") };
}

/** Text for an editable amount field: 4990 becomes "49.90". */
export function minorToInput(minor: number | null): string {
  return minor === null ? "" : (minor / 100).toFixed(2);
}

/**
 * Reads a typed amount into minor units, or null when it is not a clear amount.
 * Accepts "49,90", "49.90", "1 234,50", "1,234.50", "-15" and the Czech "49,-".
 * "1,234" could mean two very different amounts, so it is rejected rather than guessed.
 */
export function parseMoney(text: string): number | null {
  let value = text.replace(/\s/g, "").replace(/[\u2212\u2013]/g, "-");
  let sign = 1;
  if (/^[-+]/.test(value)) {
    if (value.startsWith("-")) sign = -1;
    value = value.slice(1);
  }
  value = value.replace(/[.,]-{1,2}$/, "");

  const grouped = /^(\d{1,3})((?:,\d{3})+)\.(\d{1,2})$|^(\d{1,3})((?:\.\d{3})+),(\d{1,2})$/.exec(value);
  if (grouped) {
    const whole = `${grouped[1] ?? grouped[4]}${grouped[2] ?? grouped[5]}`.replace(/[.,]/g, "");
    value = `${whole}.${grouped[3] ?? grouped[6]}`;
  } else if (/^\d{1,3}(,\d{3}){2,}$|^\d{1,3}(\.\d{3}){2,}$/.test(value)) {
    value = value.replace(/[.,]/g, "");
  }

  const match = /^(\d*)(?:[.,](\d{1,2}))?$/.exec(value);
  if (!match || (!match[1] && !match[2])) return null;
  // Built from digits, not floats, so 19.99 cannot become 1998.
  const minor = Number(match[1] || "0") * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(minor)) return null;
  return minor === 0 ? 0 : sign * minor;
}

/** Reads a quantity such as "2" or "0,532" (weighed goods). */
export function parseQuantity(text: string): number | null {
  const value = text.replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,3})?$/.test(value)) return null;
  const quantity = Number(value);
  return quantity > 0 ? quantity : null;
}
