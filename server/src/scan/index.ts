import type { ReceiptItem } from "@receipt-scanner/shared";
import type { ScanReceipt } from "../scan.types.js";
import { categorise } from "./categorise.js";
import { ScanError } from "./errors.js";
import { recognise } from "./ocr.js";
import { parseReceipt, type ParsedItem } from "./parse.js";
import { preprocess } from "./preprocess.js";
import { validateReceipt } from "./validate.js";

export { ScanError } from "./errors.js";
export { validateReceipt } from "./validate.js";

/** Fewer letters and digits than this is noise from a picture that is not a receipt. */
const MIN_CHARACTERS = 10;

/** image -> preprocess -> Tesseract -> parse -> categorise -> validate */
export const scanReceipt: ScanReceipt = async (image) => {
  const rawText = await recognise(await preprocess(image));
  if ((rawText.match(/[\p{L}\d]/gu)?.length ?? 0) < MIN_CHARACTERS) {
    throw new ScanError("NO_TEXT", "No text was found in the image.");
  }

  const { notes, items, ...parsed } = parseReceipt(rawText);
  const receipt = { ...parsed, items: addCategories(items, parsed.merchant) };
  return { ...receipt, warnings: [...notes, ...validateReceipt(receipt)], rawText };
};

function addCategories(items: ParsedItem[], merchant: string | null): ReceiptItem[] {
  const result: ReceiptItem[] = [];
  for (const item of items) {
    let category = categorise(item.name, merchant);
    // "SLEVA" says nothing by itself: a discount belongs with the item printed above it.
    if (item.amount < 0 && category === "other") category = result.at(-1)?.category ?? "other";
    result.push({ ...item, category });
  }
  return result;
}
