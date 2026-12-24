import type { ReceiptSummary } from "@receipt-scanner/shared";
import { useCallback } from "react";
import { Link, useSearchParams } from "react-router";
import { LoadError } from "../components/Feedback";
import { MonthSwitcher } from "../components/MonthSwitcher";
import { ReceiptList } from "../components/ReceiptList";
import { usePageTitle } from "../components/usePageTitle";
import { api } from "../lib/api";
import { currentMonth, formatMonth, isMonth } from "../lib/dates";
import { useLoad } from "../lib/useLoad";

function groupByMonth(receipts: ReceiptSummary[]): [string, ReceiptSummary[]][] {
  const groups = new Map<string, ReceiptSummary[]>();
  for (const receipt of receipts) {
    const month = receipt.purchasedOn?.slice(0, 7) ?? "";
    groups.set(month, [...(groups.get(month) ?? []), receipt]);
  }
  // Receipts without a date come first: they need attention.
  return [...groups].sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : b.localeCompare(a)));
}

export function ReceiptsPage() {
  usePageTitle("Receipts");
  const [params, setParams] = useSearchParams();
  const requested = params.get("month");
  const month = requested === "all" ? null : isMonth(requested) ? requested : currentMonth();
  const { data, error, loading, retry } = useLoad(useCallback((signal: AbortSignal) => api.receipts(month, signal), [month]));

  return (
    <>
      <div className="page-head">
        <h1>Receipts</h1>
        <div className="page-controls">
          {month
            ? <><Link to="?month=all">Show all months</Link><MonthSwitcher month={month} onChange={(next) => setParams({ month: next })} /></>
            : <Link to="?">Show one month</Link>}
        </div>
      </div>
      {error && <LoadError message={error} onRetry={retry} />}
      {!data && loading && <p className="quiet" role="status">Loading…</p>}
      {data && (
        <div aria-busy={loading}>
          {data.receipts.length === 0 ? (
            <div className="empty">
              <p>{month ? `No receipts from ${formatMonth(month)}.` : "No receipts yet."}</p>
              <Link className="button button-primary" to="/upload">Scan a receipt</Link>
            </div>
          ) : month ? (
            <section className="panel"><ReceiptList receipts={data.receipts} /></section>
          ) : (
            groupByMonth(data.receipts).map(([key, receipts]) => (
              <section className="panel month-group" key={key}>
                <h2>{key ? formatMonth(key) : "No date"}</h2>
                <ReceiptList receipts={receipts} />
              </section>
            ))
          )}
        </div>
      )}
    </>
  );
}
