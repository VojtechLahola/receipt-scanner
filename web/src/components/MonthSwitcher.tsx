import { currentMonth, formatMonth, shiftMonth } from "../lib/dates";

export function MonthSwitcher({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  const now = currentMonth();
  return (
    <div className="months" role="group" aria-label="Month">
      <button type="button" className="icon-button" aria-label="Previous month" onClick={() => onChange(shiftMonth(month, -1))}>
        <Chevron flip />
      </button>
      <span className="months-label" aria-live="polite">{formatMonth(month)}</span>
      <button type="button" className="icon-button" aria-label="Next month" disabled={month >= now} onClick={() => onChange(shiftMonth(month, 1))}>
        <Chevron />
      </button>
    </div>
  );
}

function Chevron({ flip = false }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d={flip ? "M10 3 5 8l5 5" : "m6 3 5 5-5 5"} fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
