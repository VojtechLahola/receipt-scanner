export type ScanErrorCode = "UNREADABLE_IMAGE" | "NO_TEXT" | "OCR_FAILED";

export class ScanError extends Error {
  readonly code: ScanErrorCode;

  constructor(code: ScanErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ScanError";
    this.code = code;
  }
}
