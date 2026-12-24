/** All amounts are integers in minor units (haléře, cents). 4990 CZK = 49,90 Kč. */
export type Category = "groceries" | "drinks" | "household" | "drugstore" | "restaurant" | "clothing" | "electronics" | "transport" | "health" | "other";
export interface User { id: string; email: string }
export interface ReceiptItem { name: string; quantity: number; /** Line total, negative for discounts. */ amount: number; category: Category }
export interface Receipt {
  id: string; status: "needs_review" | "confirmed";
  merchant: string | null; /** YYYY-MM-DD */ purchasedOn: string | null;
  currency: string; total: number | null; items: ReceiptItem[];
  /** Human-readable problems, e.g. "Items add up to 312.00, but the total says 321.00". */
  warnings: string[];
  rawText: string; createdAt: string;
}
export type ReceiptInput = Pick<Receipt, "merchant" | "purchasedOn" | "currency" | "total" | "items">;
export type ReceiptSummary = Omit<Receipt, "items" | "rawText"> & { itemCount: number };
export interface Stats {
  currency: string; total: number; receiptCount: number;
  byCategory: { category: Category; amount: number }[];
  /** Last 6 months ending with the requested one, oldest first, zero-filled. */
  byMonth: { month: string; amount: number }[];
  topMerchants: { merchant: string; amount: number; count: number }[];
}
/** Every non-2xx response. */
export interface ApiError { error: string }

/*
 * HTTP API (JSON, session cookie "sid"; everything except register/login needs it, else 401)
 * POST   /api/auth/register {email,password} 201 {user}  409 taken, 400 invalid (password min 8)
 * POST   /api/auth/login    {email,password} 200 {user}  401
 * POST   /api/auth/logout                    204
 * GET    /api/auth/me                        200 {user}
 * POST   /api/receipts      multipart field "file" (JPEG/PNG/WebP, max 10 MB)  201 {receipt} status needs_review; 415 type, 413 size, 422 no text found
 * GET    /api/receipts?month=YYYY-MM (optional)  200 {receipts: ReceiptSummary[]} newest first
 * GET    /api/receipts/:id                   200 {receipt}, 404
 * GET    /api/receipts/:id/image             the stored image
 * PUT    /api/receipts/:id  ReceiptInput     200 {receipt} status becomes confirmed
 * DELETE /api/receipts/:id                   204
 * GET    /api/stats?month=YYYY-MM&currency=CZK  200 {stats}  confirmed receipts only; month defaults to current, currency to most used
 * GET    /api/health                         200 {ok:true}
 */
