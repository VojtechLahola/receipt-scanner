import { useCallback } from "react";
import { Link, useSearchParams } from "react-router";
import { CategoryBars, MonthColumns } from "../components/Charts";
import { LoadError } from "../components/Feedback";
import { MonthSwitcher } from "../components/MonthSwitcher";
import { PriceLabel } from "../components/PriceLabel";
import { ReceiptList } from "../components/ReceiptList";
import { usePageTitle } from "../components/usePageTitle";
import { api } from "../lib/api";
import { currentMonth, formatMonth, isMonth } from "../lib/dates";
import { formatMoney } from "../lib/money";
import { useLoad } from "../lib/useLoad";

const RECENT = 5;

export function OverviewPage() {
  usePageTitle("Overview");
  const [params, setParams] = useSearchParams();
  const requested = params.get("month");
  const month = isMonth(requested) ? requested : currentMonth();
  const currency = params.get("currency");

  const stats = useLoad(useCallback((signal: AbortSignal) => api.stats(month, currency, signal), [month, currency]));
  const all = useLoad(useCallback((signal: AbortSignal) => api.receipts(null, signal), []));

  const receipts = all.data?.receipts ?? [];
  const pending = receipts.filter((r) => r.status === "needs_review").length;
  const currencies = [...new Set(receipts.filter((r) => r.status === "confirmed").map((r) => r.currency))].sort();
  const data = stats.data?.stats;

  function search(changes: Record<string, string>): string {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) next.set(key, value);
    return `?${next}`;
  }

  if (all.data && receipts.length === 0) {
    return (
      <div className="empty">
        <h1>Scan your first receipt</h1>
        <p>Take a photo or choose an image. The shop, date and items are read for you, and you check them before they count.</p>
        <Link className="button button-primary" to="/upload">Scan a receipt</Link>
      </div>
    );
  }

  return (
    <>
      <div className="page-head">
        <h1>Overview</h1>
        <div className="page-controls">
          {data && currencies.length > 1 && (
            <label className="currency-choice">
              Currency
              <select value={data.currency} onChange={(e) => setParams(search({ currency: e.target.value }))}>
                {currencies.map((code) => <option key={code}>{code}</option>)}
              </select>
            </label>
          )}
          <MonthSwitcher month={month} onChange={(next) => setParams(search({ month: next }))} />
        </div>
      </div>

      {stats.error && <LoadError message={stats.error} onRetry={stats.retry} />}
      {!data && stats.loading && <p className="quiet" role="status">Loading…</p>}
      {data && (
        <div className="overview" aria-busy={stats.loading}>
          <PriceLabel amount={data.total} currency={data.currency} title={`Spent in ${formatMonth(month)}`}>
            {data.receiptCount} confirmed {data.receiptCount === 1 ? "receipt" : "receipts"}
          </PriceLabel>
          <section className="panel area-months">
            <h2>Last 6 months</h2>
            <MonthColumns data={data.byMonth} currency={data.currency} selected={month} hrefFor={(m) => search({ month: m })} />
          </section>
          <section className="panel area-categories">
            <h2>Spending by category</h2>
            {data.byCategory.some((row) => row.amount !== 0)
              ? <CategoryBars data={data.byCategory} currency={data.currency} />
              : <p className="quiet">No confirmed receipts in {formatMonth(month)}.</p>}
          </section>
          <section className="panel area-merchants">
            <h2>Top shops</h2>
            {data.topMerchants.length > 0 ? (
              <ol className="merchants">
                {data.topMerchants.map((row) => (
                  <li key={row.merchant}>
                    <span>{row.merchant}</span>
                    <span className="quiet">{row.count} {row.count === 1 ? "visit" : "visits"}</span>
                    <span className="num">{formatMoney(row.amount, data.currency)}</span>
                  </li>
                ))}
              </ol>
            ) : <p className="quiet">Shops appear here once you confirm a receipt.</p>}
          </section>
        </div>
      )}

      <section className="panel recent">
        <div className="panel-head">
          <h2>Recent receipts</h2>
          <Link to="/receipts?month=all">All receipts</Link>
        </div>
        {pending > 0 && (
          <p className="pending">
            {pending === 1 ? "1 receipt needs" : `${pending} receipts need`} review before {pending === 1 ? "it counts" : "they count"} towards your spending.
          </p>
        )}
        {all.error && <LoadError message={all.error} onRetry={all.retry} />}
        <ReceiptList receipts={receipts.slice(0, RECENT)} />
      </section>
    </>
  );
}
