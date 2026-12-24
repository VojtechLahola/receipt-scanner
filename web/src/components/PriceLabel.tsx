import type { ReactNode } from "react";
import { formatMoney, moneyParts } from "../lib/money";

/** The month's total, set like a supermarket shelf label. */
export function PriceLabel({ amount, currency, title, children }: { amount: number; currency: string; title: string; children: ReactNode }) {
  const { symbol, whole, fraction } = moneyParts(amount, currency);
  return (
    <section className="price-label" aria-label={title}>
      <h2>{title}</h2>
      <p className="price">
        <span className="visually-hidden">{formatMoney(amount, currency)}</span>
        <span aria-hidden="true" className={whole.length > 7 ? "price-figures is-long" : "price-figures"}>
          <span className="price-whole">{whole}</span>
          <span className="price-side">
            <span className="price-fraction">{fraction}</span>
            <span className="price-symbol">{symbol}</span>
          </span>
        </span>
      </p>
      <p className="price-note">{children}</p>
    </section>
  );
}
