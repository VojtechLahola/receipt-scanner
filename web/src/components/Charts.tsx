import type { Stats } from "@receipt-scanner/shared";
import { Link } from "react-router";
import { CATEGORY_LABELS } from "../lib/categories";
import { formatMonth, formatMonthShort } from "../lib/dates";
import { formatMoney, formatMoneyShort } from "../lib/money";

const share = (amount: number, max: number) => (max > 0 ? `${(Math.max(0, amount) / max) * 100}%` : "0%");

export function CategoryBars({ data, currency }: { data: Stats["byCategory"]; currency: string }) {
  const rows = [...data].filter((row) => row.amount !== 0).sort((a, b) => b.amount - a.amount);
  const max = Math.max(0, ...rows.map((row) => row.amount));
  return (
    <ul className="bars">
      {rows.map((row) => (
        <li key={row.category}>
          <span className="bar-name">{CATEGORY_LABELS[row.category]}</span>
          <span className="bar-amount">{formatMoney(row.amount, currency)}</span>
          <span className="bar-track" aria-hidden="true"><span className="bar" style={{ width: share(row.amount, max) }} /></span>
        </li>
      ))}
    </ul>
  );
}

export function MonthColumns({ data, currency, selected, hrefFor }: {
  data: Stats["byMonth"];
  currency: string;
  selected: string;
  hrefFor: (month: string) => string;
}) {
  const max = Math.max(0, ...data.map((row) => row.amount));
  return (
    <ul className="columns">
      {data.map((row) => (
        <li key={row.month}>
          <Link
            to={hrefFor(row.month)}
            className="column"
            aria-current={row.month === selected ? "true" : undefined}
            aria-label={`${formatMonth(row.month)}: ${formatMoney(row.amount, currency)}`}
            title={formatMoney(row.amount, currency)}
          >
            <span className="column-plot">
              <span className="column-amount">{row.amount === 0 ? "0" : formatMoneyShort(row.amount, currency)}</span>
              <span className="column-bar" style={{ height: `calc((100% - 1.5rem) * ${max > 0 ? Math.max(0, row.amount) / max : 0})` }} />
            </span>
            <span className="column-month">{formatMonthShort(row.month)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
