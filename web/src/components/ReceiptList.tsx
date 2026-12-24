import type { ReceiptSummary } from "@receipt-scanner/shared";
import { Link } from "react-router";
import { formatDate } from "../lib/dates";
import { formatMoney } from "../lib/money";

export function ReceiptList({ receipts }: { receipts: ReceiptSummary[] }) {
  return (
    <ul className="receipts">
      {receipts.map((receipt) => (
        <li key={receipt.id}>
          <Link to={`/receipts/${receipt.id}`} className={receipt.status === "needs_review" ? "receipt needs-review" : "receipt"}>
            <span className="receipt-merchant">{receipt.merchant ?? "Unknown shop"}</span>
            <span className="receipt-total">{receipt.total === null ? "No total" : formatMoney(receipt.total, receipt.currency)}</span>
            <span className="receipt-meta">
              {receipt.purchasedOn ? formatDate(receipt.purchasedOn) : "No date"}, {receipt.itemCount} {receipt.itemCount === 1 ? "item" : "items"}
            </span>
            {receipt.status === "needs_review" && <span className="review-mark">Needs review</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
