/** "Zaokrouhlení" -> "ZAOKROUHLENI": lets keywords match with or without diacritics. */
export function plain(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
}

export interface Amount {
  /** Minor units: "24,90" -> 2490. */
  value: number;
  start: number;
  end: number;
}

// Each part of the amount pattern, from left to right:
const NOT_INSIDE_WORD = String.raw`(?<![\p{L}\d]|\d[.,])`;
const SIGN = String.raw`(?:-\s?)?`;
const CURRENCY_BEFORE = String.raw`(?:[€£$]\s?)?`;
const THOUSANDS = String.raw`\d{1,3}(?:[ .,']\d{3})+[.,]\d{2}`;
const DECIMAL = String.raw`\d{1,6}[.,]\d{2}`;
const WHOLE_CROWNS = String.raw`\d{1,6}(?:,-|(?=\s?K[čcéeě]))`;
// Not followed by more digits (a date), a percent sign or a unit such as "0,75 l".
const NOT_DATE_PERCENT_OR_UNIT = String.raw`(?!\d|\s?[.,]\s?\d|\s?%|\s?(?:l|ml|cl|g|kg|m|cm)(?![\p{L}\d]))`;
const MINUS_AFTER = String.raw`(?:-(?!\d))?`;

const AMOUNT = new RegExp(
  `${NOT_INSIDE_WORD}(${SIGN})${CURRENCY_BEFORE}(${SIGN})(${THOUSANDS}|${DECIMAL}|${WHOLE_CROWNS})${NOT_DATE_PERCENT_OR_UNIT}(${MINUS_AFTER})`,
  "giu",
);

/** Finds every price on a line. Expects a line that went through `repairNumbers`. */
export function findAmounts(line: string): Amount[] {
  return [...line.matchAll(AMOUNT)].map((match) => {
    const [whole, signBefore, signAfterCurrency, digits = "", minusAfter] = match;
    const negative = Boolean(signBefore || signAfterCurrency || minusAfter);
    const value = toMinorUnits(digits);
    return { value: negative ? -value : value, start: match.index, end: match.index + whole.length };
  });
}

function toMinorUnits(digits: string): number {
  const hasDecimals = /[.,]\d{2}$/.test(digits);
  const onlyDigits = Number(digits.replace(/\D/g, ""));
  return hasDecimals ? onlyDigits : onlyDigits * 100;
}

const MISREAD_DIGITS: Record<string, string> = { O: "0", o: "0", Q: "0", l: "1", I: "1", "|": "1", S: "5" };

/** Undoes typical OCR mistakes inside numbers: "24,9O" -> "24,90", "24 , 90" -> "24,90". */
export function repairNumbers(line: string): string {
  return line
    .replace(/[−–—]/g, "-")
    .replace(/(?<![\p{L}\d])[\dOoQlI|S]{1,5} ?[.,] ?[\dOoQlI|S]{2}(?![\p{L}\d])/gu, (token) =>
      // "0,5l" is a volume, not a misread 0,51.
      /\d/.test(token) && !/\d[.,]\d ?l$/.test(token) ? token.replace(/[OoQlI|S]/g, (char) => MISREAD_DIGITS[char] ?? char) : token,
    )
    .replace(/(\d) ?([.,]) ?(\d{2})(?!\d)/g, "$1$2$3");
}

/** Repairs OCR mistakes in keywords: "T0TAL" -> "TOTAL", "C E L K E M" -> "CELKEM". */
export function keywordText(line: string): string {
  return plain(line)
    .replace(/(?<=[A-Z])0|0(?=[A-Z])/g, "O")
    .replace(/(?<=[A-Z])[1|](?=[A-Z])/g, "I")
    .replace(/\b[A-Z](?: [A-Z]){3,}\b/g, (spaced) => spaced.replaceAll(" ", ""));
}

/** True when some word of the text equals the keyword, allowing one misread letter. */
export function hasSimilarWord(text: string, keyword: string): boolean {
  return text.split(/[^A-Z0-9]+/).some(
    (word) => word.length === keyword.length && [...word].filter((char, i) => char !== keyword[i]).length <= 1,
  );
}
