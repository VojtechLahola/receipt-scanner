import type { ReceiptInput } from "@receipt-scanner/shared";
export interface ScanResult extends ReceiptInput { warnings: string[]; rawText: string }

/**
 * Contract between the scanning module (src/scan) and the rest of the server.
 * src/scan/index.ts exports:
 *   scanReceipt: ScanReceipt            image -> preprocess -> Tesseract -> parse -> categorise
 *   validateReceipt(input: ReceiptInput): string[]   the warnings for (edited) data
 *   class ScanError extends Error { code: "UNREADABLE_IMAGE" | "NO_TEXT" | "OCR_FAILED" }
 */
export type ScanReceipt = (image: Buffer) => Promise<ScanResult>;
