import { formatMoney } from "../lib/money";
import type { SumCheck } from "../lib/receiptForm";

export function SumCheckLine({ check, currency, onUseSum }: { check: SumCheck; currency: string; onUseSum: (sum: number) => void }) {
  const money = (minor: number) => formatMoney(minor, currency);
  return (
    <div className={`sum-check is-${check.state}`}>
      <p role="status">
        {check.state === "invalid" && "Some item amounts are missing or unclear, so they can't be added up."}
        {check.state === "no-total" && `Items add up to ${money(check.sum)}. Enter the total to compare.`}
        {check.state === "match" && `Items add up to ${money(check.sum)}, same as the total.`}
        {check.state === "mismatch" && `Items add up to ${money(check.sum)}, total says ${money(check.total)}. Difference: ${money(Math.abs(check.total - check.sum))}.`}
      </p>
      {(check.state === "mismatch" || check.state === "no-total") && (
        <button type="button" className="link-button" onClick={() => onUseSum(check.sum)}>Set total to {money(check.sum)}</button>
      )}
    </div>
  );
}
