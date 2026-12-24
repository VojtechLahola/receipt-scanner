import type { Category } from "@receipt-scanner/shared";
import { useEffect, useRef, useState } from "react";
import { CATEGORIES, CATEGORY_LABELS } from "../lib/categories";
import { emptyRow, type FormErrors, type ItemRow } from "../lib/receiptForm";

interface Props { items: ItemRow[]; errors: FormErrors; onChange: (items: ItemRow[]) => void }

export function ItemRows({ items, errors, onChange }: Props) {
  const list = useRef<HTMLOListElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [focusRow, setFocusRow] = useState<number | null>(null);

  useEffect(() => {
    if (focusRow === null) return;
    list.current?.querySelector<HTMLElement>(`#name-${focusRow}`)?.focus();
    setFocusRow(null);
  }, [focusRow]);

  const update = (key: number, changes: Partial<ItemRow>) =>
    onChange(items.map((row) => (row.key === key ? { ...row, ...changes } : row)));

  function add() {
    const row = emptyRow();
    onChange([...items, row]);
    setFocusRow(row.key);
  }

  function remove(index: number) {
    const rest = items.filter((_, i) => i !== index);
    onChange(rest);
    const neighbour = rest[Math.min(index, rest.length - 1)];
    if (neighbour) setFocusRow(neighbour.key);
    else addButton.current?.focus();
  }

  return (
    <fieldset className="items">
      <legend>Items</legend>
      <div className="item-head" aria-hidden="true"><span>Name</span><span>Category</span><span>Quantity</span><span>Amount</span></div>
      <ol ref={list}>
        {items.map((row, index) => {
          const n = index + 1;
          const bind = (field: "name" | "quantity" | "amount") => {
            const id = `${field}-${row.key}`;
            return {
              id,
              value: row[field],
              autoComplete: "off",
              "aria-invalid": errors[id] ? true : undefined,
              "aria-describedby": errors[id] ? `${id}-error` : undefined,
              onChange: (e: { target: { value: string } }) => update(row.key, { [field]: e.target.value }),
            };
          };
          const problem = (field: string) => errors[`${field}-${row.key}`] && <p className="field-error" id={`${field}-${row.key}-error`}>{errors[`${field}-${row.key}`]}</p>;
          return (
            <li key={row.key} className="item">
              <div className="item-name">
                <input {...bind("name")} aria-label={`Item ${n} name`} placeholder="Item name" />
                {problem("name")}
              </div>
              <div className="item-category">
                <select aria-label={`Item ${n} category`} value={row.category} onChange={(e) => update(row.key, { category: e.target.value as Category })}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
                </select>
              </div>
              <div className="item-quantity">
                <input {...bind("quantity")} className="num" inputMode="decimal" aria-label={`Item ${n} quantity`} />
                {problem("quantity")}
              </div>
              <div className="item-amount">
                {/* Not inputMode="decimal": phone number pads often have no minus key, needed for discounts. */}
                <input {...bind("amount")} className="num" aria-label={`Item ${n} amount`} placeholder="0.00" />
                {problem("amount")}
              </div>
              <button type="button" className="icon-button item-remove" aria-label={`Remove item ${n}${row.name ? `, ${row.name}` : ""}`} onClick={() => remove(index)}>
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" stroke="currentColor" strokeWidth="2" /></svg>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="items-foot">
        <button ref={addButton} type="button" className="button" onClick={add}>Add item</button>
        <p className="hint">Enter discounts as a negative amount.</p>
      </div>
    </fieldset>
  );
}
