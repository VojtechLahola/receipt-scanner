import { findAmounts, hasSimilarWord, keywordText, plain, repairNumbers } from "./text.js";

export interface ParsedItem {
  name: string;
  quantity: number;
  /** Line total in minor units, negative for discounts. */
  amount: number;
}

export interface ParsedReceipt {
  merchant: string | null;
  purchasedOn: string | null;
  currency: string;
  total: number | null;
  items: ParsedItem[];
  /** Things the parser had to decide that a person should check. */
  notes: string[];
}

/**
 * Turns OCR text into receipt data. Pure function: same text in, same data out.
 * Each line is first given a kind (total, payment, item, ...), then the kinds are read in order.
 */
export function parseReceipt(text: string): ParsedReceipt {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const classified = classifyLines(lines);
  const totals = findTotals(classified);
  const { total, note } = chooseTotal(totals);
  const items = readItems(classified, totals);

  addAdjustments(items, classified, total);
  return {
    merchant: findMerchant(lines),
    purchasedOn: findDate(lines),
    currency: findCurrency(text),
    total,
    items,
    notes: note ? [note] : [],
  };
}

// ---------------------------------------------------------------- line kinds

type LineKind = "final-total" | "total" | "adjustment" | "payment" | "discount" | "ignored" | "other";

interface Line {
  text: string;
  kind: LineKind;
}

const VAT_TABLE_HEADER = /\b(SAZBA|ZAKLAD|REKAPITULACE)\b.*\b(DPH|DAN|ZAKLAD)\b|\bREKAPITULACE\b|\bVAT (RATE|SUMMARY)\b/;
const NOT_THE_TOTAL =
  /MEZISOUCET|SUB ?-?TOTAL|\bDPH\b|\bVAT\b|\bZAKLAD|POLOZ|\bITEMS?\b|USETR|SAVING|SAVED|SLEV|DISCOUNT|\bBOD[UY]?\b|\bPOINTS\b|\bKS\b/;
const FINAL_TOTAL = /K ?U[HN]RAD|K PLATBE|K ZAPLACENI|GRAND TOTAL|AMOUNT DUE|BALANCE DUE|TOTAL DUE|TO PAY/;
const TOTAL = /^\W*(CELKEM|CELKOVA CASTKA|SOUCET|SUMA|TOTAL|BALANCE)\b/;
const ADJUSTMENT = /ZAOKR|^ROUNDING|^(SALES )?TAX\b/;
const PAYMENT =
  /^\W*(HOTOV|VRACENO|VRATIT|KARTA\b|KARTOU|PLATBA|PLATEBNI|PRIJATO|ZAPLACENO|STRAVENK|CASH\b|CHANGE\b|(CREDIT |DEBIT )?CARD\b|VISA\b|MASTERCARD|MAESTRO|CONTACTLESS|PAID\b|TENDERED)/;
const DISCOUNT = /\bSLEV[AY]\b|\bRABAT\b|\bKUPON|\bDISCOUNT\b|\bCOUPON\b|\bVOUCHER\b/;
const IGNORED =
  /\b(ICO?|DIC|DPH|VAT|TEL|TELEFON|PHONE|FIK|BKP|PKP|UCTENKA|DOKLAD|RECEIPT|POKLADNA|POKLADNI|DATUM|DATE|WWW)\b|MEZISOUCET|SUB ?-?TOTAL|USETR|YOU SAVED|CELKOVA SLEVA|SLEVY? CELKEM|TOTAL (SAVINGS?|DISCOUNT)|ZAKLAD DANE/;

function classifyLines(lines: string[]): Line[] {
  let inVatTable = false;
  return lines.map((original) => {
    const keywords = keywordText(original);
    let kind = lineKind(keywords);
    if (VAT_TABLE_HEADER.test(keywords)) inVatTable = true;
    // "CELKEM 335,54 56,46 392,00" inside the VAT table is not the receipt total.
    if (inVatTable && (kind === "total" || kind === "other")) kind = "ignored";
    return { text: repairNumbers(original), kind };
  });
}

function lineKind(keywords: string): LineKind {
  const canBeTotal = !NOT_THE_TOTAL.test(keywords);
  if (canBeTotal && FINAL_TOTAL.test(keywords)) return "final-total";
  if (canBeTotal && (TOTAL.test(keywords) || hasSimilarWord(keywords, "CELKEM"))) return "total";
  if (ADJUSTMENT.test(keywords)) return "adjustment";
  if (PAYMENT.test(keywords)) return "payment";
  if (IGNORED.test(keywords)) return "ignored";
  if (DISCOUNT.test(keywords)) return "discount";
  return "other";
}

// --------------------------------------------------------------------- total

interface Total {
  value: number;
  lineIndex: number;
  isFinal: boolean;
}

function findTotals(lines: Line[]): Total[] {
  return lines.flatMap((line, lineIndex) => {
    if (line.kind !== "total" && line.kind !== "final-total") return [];
    const next = lines[lineIndex + 1];
    let value = readTotal(line.text);
    // Large print sometimes puts the amount on a line of its own.
    if (value === null && next && !/\p{L}{3}/u.test(next.text)) value = readTotal(next.text);
    return value === null ? [] : [{ value, lineIndex, isFinal: line.kind === "final-total" }];
  });
}

function readTotal(text: string): number | null {
  // Only one amount is expected here, so "3 12,00" can be nothing but a split 312,00.
  const joined = text.replace(/(\d) (?=\d)/g, "$1");
  return findAmounts(joined).at(-1)?.value ?? null;
}

/** "K úhradě" beats "Celkem"; the last one printed wins; disagreement is reported. */
function chooseTotal(totals: Total[]): { total: number | null; note?: string } {
  const finals = totals.filter((total) => total.isFinal);
  const candidates = finals.length > 0 ? finals : totals;
  const chosen = candidates.at(-1);
  if (!chosen) return { total: null };
  const disagree = candidates.some((candidate) => candidate.value !== chosen.value);
  return disagree
    ? { total: chosen.value, note: "Several different totals were found, please check the total" }
    : { total: chosen.value };
}

// --------------------------------------------------------------------- items

/** Everything that may follow the price: currency, VAT letter or rate, stray marks. */
const AFTER_PRICE = /^\s*(?:K[čcéeě]|CZK|EUR|GBP|USD|[€£$])?\s*(?:[A-Z]|\d{1,2}\s?%)?\s*[*.|:]?$/iu;
/** "2 ks x 24,90", "0,452 kg x 39,90 Kč/kg", "2x 24,90" at the end of a text. */
const QUANTITY_AND_PRICE =
  /(?<![\d.,])(\d{1,3}(?:[.,]\d{1,3})?)\s*(ks|kg|g|l|pcs?|ea|bal)?\.?\s*([x×*]|(?<=ks|kg)\s)\s*[€£$]?(\d{1,6}[.,]\d{2})\s*(?:(?:K[čcéeě]|CZK|EUR|[€£$])?\s*(?:\/\s*\p{L}+)?)$/iu;
const LEADING_QUANTITY = /^(\d{1,3})\s*(?:[x×]|ks\b)\s*(?=\p{L})/iu;
const TRAILING_QUANTITY = /\s(\d{1,3})\s*(?:ks|pcs|x)\.?$/iu;
const LEADING_NUMBER = /^(\d{1,2})\s+(?=\p{L})/u;

function readItems(lines: Line[], totals: Total[]): ParsedItem[] {
  const firstTotal = totals[0]?.lineIndex ?? lines.findIndex((line) => line.kind === "payment");
  const itemsEnd = firstTotal === -1 ? lines.length : firstTotal;
  const lastTotal = totals.at(-1)?.lineIndex ?? itemsEnd;

  const items: ParsedItem[] = [];
  /** A line without a price: maybe the name of the item priced on the next line. */
  let pendingName: string | null = null;

  lines.slice(0, lastTotal).forEach((line, index) => {
    // Between "Celkem" and "K úhradě" only discounts can still change the price.
    const wanted = index < itemsEnd ? line.kind === "other" || line.kind === "discount" : line.kind === "discount";
    if (!wanted || isDate(line.text)) {
      pendingName = null;
      return;
    }

    const previous = items.at(-1);
    const quantityOnly = matchQuantity(line.text);
    if (quantityOnly && !hasName(quantityOnly.before)) {
      const computed = Math.round(quantityOnly.quantity * quantityOnly.unitPrice);
      if (pendingName) items.push({ name: pendingName, quantity: quantityOnly.quantity, amount: computed });
      else if (previous) previous.quantity = quantityOnly.quantity;
      pendingName = null;
      return;
    }

    const priced = splitPrice(line.text);
    if (!priced) {
      pendingName = hasName(line.text) ? cleanName(line.text) : null;
      return;
    }

    const details = readDetails(priced.before, priced.amount);
    if (hasName(details.name)) {
      const amount = line.kind === "discount" ? -Math.abs(priced.amount) : priced.amount;
      items.push({ name: cleanName(details.name), quantity: details.quantity, amount });
    } else if (pendingName) {
      items.push({ name: pendingName, quantity: details.quantity, amount: priced.amount });
    } else if (previous && previous.amount === priced.amount) {
      previous.quantity = details.quantity; // "2 ks x 24,90   49,80" repeating the line above
    }
    pendingName = null;
  });

  return takeLeadingQuantities(items);
}

/** Splits "Máslo 250 g   54,90 B" into the text before the price and the price. */
function splitPrice(text: string): { before: string; amount: number } | null {
  const price = findAmounts(text).at(-1);
  if (!price || !AFTER_PRICE.test(text.slice(price.end))) return null;
  // In "Káva - 45,00" the lone dash is a separator, unless the line is a discount.
  const loneDash = /^-\s/.test(text.slice(price.start)) && !DISCOUNT.test(plain(text));
  return { before: text.slice(0, price.start), amount: loneDash ? Math.abs(price.value) : price.value };
}

function matchQuantity(text: string) {
  // The VAT letter may follow: "2 ks x 24,90 B".
  const match = QUANTITY_AND_PRICE.exec(text.trim().replace(/(\d)\s+[A-E]$/, "$1"));
  if (!match) return null;
  return {
    before: text.trim().slice(0, match.index),
    quantity: Number(match[1]!.replace(",", ".")),
    unitPrice: Number(match[4]!.replace(/\D/g, "")),
  };
}

/** Takes quantity and unit price out of the text before the line total. */
function readDetails(before: string, amount: number): { name: string; quantity: number } {
  const text = before.trim();
  const withUnit = matchQuantity(text);
  if (withUnit) return { name: withUnit.before, quantity: withUnit.quantity };

  // "Rohlík 5 2,90 14,50": believed only because 5 x 2,90 = 14,50.
  const columns = /(?:^|\s)(\d{1,3})\s+(\d{1,6}[.,]\d{2})$/.exec(text);
  if (columns && Number(columns[1]) * Number(columns[2]!.replace(/\D/g, "")) === amount) {
    return { name: text.slice(0, columns.index), quantity: Number(columns[1]) };
  }

  let name = text;
  let quantity = 1;
  const unitPrice = findAmounts(text).at(-1);
  const ratio = unitPrice ? amount / unitPrice.value : 0;
  // "Chléb 39,90 39,90": a price in the middle is the unit price if it divides the line total.
  if (unitPrice && Number.isInteger(ratio) && ratio >= 1 && ratio <= 99) {
    name = text.slice(0, unitPrice.start).trim();
    quantity = ratio;
  }
  const written = LEADING_QUANTITY.exec(name) ?? TRAILING_QUANTITY.exec(name);
  if (written) return { name: name.replace(written[0], ""), quantity: Number(written[1]) };
  return { name, quantity };
}

/** "2 Cappuccino": a bare number is a quantity only if (nearly) every line starts with one. */
function takeLeadingQuantities(items: ParsedItem[]): ParsedItem[] {
  const products = items.filter((item) => item.amount >= 0);
  const numbered = products.filter((item) => LEADING_NUMBER.test(item.name));
  if (numbered.length < 2 || numbered.length < products.length * 0.75) return items;
  return items.map((item) => {
    const match = LEADING_NUMBER.exec(item.name);
    const quantity = Number(match?.[1]);
    if (!match || quantity < 1 || item.quantity !== 1) return item;
    return { ...item, name: item.name.slice(match[0].length), quantity };
  });
}

/**
 * Cash rounding and US sales tax are part of the total but are not products.
 * They become items only when that makes the sum come out exactly.
 */
function addAdjustments(items: ParsedItem[], lines: Line[], total: number | null): void {
  if (total === null || items.length === 0) return;
  let missing = total - items.reduce((sum, item) => sum + item.amount, 0);
  for (const line of lines) {
    if (missing === 0) return;
    if (line.kind !== "adjustment") continue;
    const price = splitPrice(line.text);
    // OCR often loses a small minus sign, so the size decides and the sum gives the sign.
    if (price && Math.abs(price.amount) === Math.abs(missing)) {
      items.push({ name: cleanName(price.before), quantity: 1, amount: missing });
      missing = 0;
    }
  }
}

function hasName(text: string): boolean {
  return /\p{L}{2}/u.test(text);
}

function cleanName(text: string): string {
  return text.replace(/\s+/g, " ").replace(/^[^\p{L}\d]+|[\s\-:.,;|*_=€£$]+$/gu, "");
}

// ------------------------------------------------- merchant, date, currency

const NOT_A_MERCHANT =
  /\b(ICO?|DIC|DPH|VAT|TEL|TELEFON|PHONE|UCTENKA|DOKLAD|RECEIPT|INVOICE|FAKTURA|POKLADNA|DATUM|DATE|WWW|VITEJTE|VITAME|WELCOME|PROVOZOVNA|DANOVY|ULICE|ZJEDNODUSENY|KOPIE|COPY)\b|@|HTTP|\.CZ\b|\.COM\b/;
/** "Javorová 12, 760 01 Zlín": a postcode or a house number at the end of a part. */
const ADDRESS = /\b\d{3} ?\d{2}\b|\p{L}{3,} \d+[a-z]?(\/\d+)?\s*(,|$)|^\d+ \p{L}+ (street|st|lane|road|rd|avenue|ave)\b/iu;

/** The shop name is the first header line that is not an address, ID or greeting. */
function findMerchant(lines: string[]): string | null {
  for (const line of lines.slice(0, 8)) {
    const letters = line.match(/\p{L}/gu)?.length ?? 0;
    const mostlyLetters = letters >= 3 && letters >= line.replace(/\s/g, "").length * 0.6;
    if (findAmounts(repairNumbers(line)).length > 0 && !isDate(line)) return null; // items have started
    if (mostlyLetters && !NOT_A_MERCHANT.test(keywordText(line)) && !ADDRESS.test(line) && !isDate(line)) {
      // A paper edge can add a stray letter far from the name: keep the longest column.
      const columns = line.split(/\s{3,}/).sort((a, b) => b.length - a.length);
      return cleanName(columns[0]!);
    }
  }
  return null;
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const NOT_PURCHASE_DATE = /ZARUK|PLATNOST|PLATI DO|WARRANTY|EXPIR|VALID|VRATIT DO|SPOTREB/;

function findDate(lines: string[]): string | null {
  const dates = lines.flatMap((line) => {
    const keywords = plain(line);
    const date = NOT_PURCHASE_DATE.test(keywords) ? null : dateIn(line);
    return date ? [{ date, labelled: /\bDATUM\b|\bDATE\b/.test(keywords) }] : [];
  });
  return (dates.find((found) => found.labelled) ?? dates[0])?.date ?? null;
}

const isDate = (line: string) => dateIn(line) !== null;

function dateIn(line: string): string | null {
  // Letters read in place of digits: "24.l2.2O26".
  const text = line
    .replace(/(?<=[\d./-])[OolI|](?=[\d./-])/g, (char) => (/[Oo]/.test(char) ? "0" : "1"))
    // A dot read as a comma: "24, 12. 2026". The full year makes sure it is not a price.
    .replace(/(?<![\d.,])(\d{1,2})[.,]\s?(\d{1,2})[.,]\s?(?=20\d{2}(?!\d))/g, "$1.$2.");

  const iso = /(?<!\d)(20\d{2})-(\d{2})-(\d{2})(?!\d)/.exec(text);
  if (iso) return validDate(iso[1]!, iso[2]!, iso[3]!);

  const numeric = /(?<![\d.,])(\d{1,2})\s?([./-])\s?(\d{1,2})\s?\2\s?(20\d{2}|\d{2})(?![\d.,]*\d)/.exec(text);
  if (numeric) {
    const [, first = "", , second = "", year = ""] = numeric;
    // Day first, as in Europe; month first only when the other order is impossible.
    return validDate(year, second, first) ?? validDate(year, first, second);
  }

  const named = /(?<!\d)(\d{1,2})\s?([A-Z]{3})[A-Z]*\.?\s(20\d{2})/.exec(plain(text));
  if (named) return validDate(named[3]!, String(MONTHS.indexOf(named[2]!) + 1), named[1]!);
  return null;
}

function validDate(year: string, month: string, day: string): string | null {
  const iso = `${year.length === 2 ? `20${year}` : year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  // Date turns 31 February into 3 March, so compare it with what we put in.
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(iso) ? iso : null;
}

/** The currency mentioned most often; crowns when the receipt mentions none. */
function findCurrency(text: string): string {
  const patterns: [string, RegExp][] = [
    ["CZK", /(?<!\p{L})K[čcéě](?!\p{L})|\bCZK\b|\d,-/gu],
    ["EUR", /€|\bEUR\b/g],
    ["GBP", /£|\bGBP\b/g],
    ["USD", /\$|\bUSD\b/g],
  ];
  const counts = patterns.map(([code, pattern]) => ({ code, count: text.match(pattern)?.length ?? 0 }));
  const best = counts.reduce((a, b) => (b.count > a.count ? b : a));
  return best.count > 0 ? best.code : "CZK";
}
