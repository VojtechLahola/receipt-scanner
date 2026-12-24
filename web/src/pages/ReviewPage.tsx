import type { Receipt } from "@receipt-scanner/shared";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useBlocker, useNavigate, useParams } from "react-router";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { LoadError } from "../components/Feedback";
import { ItemRows } from "../components/ItemRows";
import { SumCheckLine } from "../components/SumCheckLine";
import { usePageTitle } from "../components/usePageTitle";
import { api, errorMessage } from "../lib/api";
import { minorToInput } from "../lib/money";
import { checkSum, toForm, validate, type FormErrors, type ReceiptForm } from "../lib/receiptForm";
import { useLoad } from "../lib/useLoad";
import { NotFoundPage } from "./NotFoundPage";

const CURRENCIES = ["CZK", "EUR", "USD", "GBP", "PLN", "HUF", "CHF"];

export function ReviewPage() {
  const { id = "" } = useParams();
  const { data, error, status, retry } = useLoad(useCallback((signal: AbortSignal) => api.receipt(id, signal), [id]));
  if (status === 404) return <NotFoundPage />;
  if (error) return <LoadError message={error} onRetry={retry} />;
  if (!data || data.receipt.id !== id) return <p className="quiet" role="status">Loading…</p>;
  return <Review key={id} receipt={data.receipt} />;
}

function Review({ receipt }: { receipt: Receipt }) {
  const confirmed = receipt.status === "confirmed";
  const title = confirmed ? "Edit receipt" : "Check the receipt";
  usePageTitle(title);
  const navigate = useNavigate();
  const [initial] = useState(() => toForm(receipt));
  const [form, setForm] = useState<ReceiptForm>(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<"ask" | "busy" | null>(null);
  const formElement = useRef<HTMLFormElement>(null);
  const done = useRef(false);

  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    dirty && !done.current && currentLocation.pathname !== nextLocation.pathname);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (Object.keys(errors).length > 0) formElement.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  const set = (changes: Partial<ReceiptForm>) => setForm((previous) => ({ ...previous, ...changes }));
  const check = checkSum(form);
  // The live check below the items replaces the server's sum warning, which goes stale on the first edit.
  const warnings = receipt.warnings.filter((warning) => !/^items add up/i.test(warning));
  const currencies = CURRENCIES.includes(form.currency) ? CURRENCIES : [form.currency, ...CURRENCIES];

  async function save(event: FormEvent) {
    event.preventDefault();
    const result = validate(form);
    setErrors(result.errors ?? {});
    if (!result.input) return;
    setSaving(true);
    setFailure(null);
    try {
      const saved = (await api.confirm(receipt.id, result.input)).receipt;
      done.current = true;
      navigate(`/receipts?month=${saved.purchasedOn?.slice(0, 7) ?? "all"}`, { state: { flash: `Receipt from ${saved.merchant ?? "unknown shop"} ${confirmed ? "saved" : "confirmed"}.` } });
    } catch (reason) {
      setFailure(errorMessage(reason));
      setSaving(false);
    }
  }

  async function remove() {
    setDeleting("busy");
    setFailure(null);
    try {
      await api.remove(receipt.id);
      done.current = true;
      navigate("/receipts?month=all", { state: { flash: "Receipt deleted." } });
    } catch (reason) {
      setFailure(errorMessage(reason));
      setDeleting(null);
    }
  }

  const fieldError = (key: string) => errors[key] && <p className="field-error" id={`${key}-error`}>{errors[key]}</p>;
  const invalid = (key: string) => ({ "aria-invalid": errors[key] ? true : undefined, "aria-describedby": errors[key] ? `${key}-error` : undefined });

  return (
    <>
      <div className="page-head"><h1>{title}</h1></div>
      <div className="review">
        <ReceiptImage id={receipt.id} rawText={receipt.rawText} />
        <form ref={formElement} className="panel review-form" onSubmit={save} noValidate>
          {warnings.length > 0 && (
            <div className="notice notice-warning">
              <h2>Check these first</h2>
              <ul>{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
            </div>
          )}
          <div className="facts">
            <div className="field field-wide">
              <label htmlFor="merchant">Shop</label>
              <input id="merchant" value={form.merchant} {...invalid("merchant")} onChange={(e) => set({ merchant: e.target.value })} />
              {fieldError("merchant")}
            </div>
            <div className="field">
              <label htmlFor="purchasedOn">Date</label>
              <input id="purchasedOn" type="date" value={form.purchasedOn} {...invalid("purchasedOn")} onChange={(e) => set({ purchasedOn: e.target.value })} />
              {fieldError("purchasedOn")}
            </div>
            <div className="field">
              <label htmlFor="currency">Currency</label>
              <select id="currency" value={form.currency} onChange={(e) => set({ currency: e.target.value })}>
                {currencies.map((code) => <option key={code}>{code}</option>)}
              </select>
            </div>
          </div>

          <ItemRows items={form.items} errors={errors} onChange={(items) => set({ items })} />

          <div className="totals">
            <div className="field field-total">
              <label htmlFor="total">Total</label>
              <input id="total" className="num" autoComplete="off" value={form.total} {...invalid("total")} onChange={(e) => set({ total: e.target.value })} />
              {fieldError("total")}
            </div>
            <SumCheckLine check={check} currency={form.currency} onUseSum={(sum) => set({ total: minorToInput(sum) })} />
          </div>

          {failure && <p className="notice notice-error" role="alert">{failure}</p>}
          <div className="actions form-actions">
            <button className="button button-primary" disabled={saving}>{saving ? "Saving…" : confirmed ? "Save changes" : "Confirm receipt"}</button>
            <button type="button" className="button button-quiet-danger" disabled={saving} onClick={() => setDeleting("ask")}>Delete receipt</button>
          </div>
        </form>
      </div>

      {deleting && (
        <ConfirmDialog
          title="Delete this receipt?"
          confirmLabel={deleting === "busy" ? "Deleting…" : "Delete receipt"}
          cancelLabel="Keep it"
          busy={deleting === "busy"}
          onConfirm={remove}
          onCancel={() => setDeleting(null)}
        >
          <p>The image and all its items will be removed. This can't be undone.</p>
        </ConfirmDialog>
      )}
      {blocker.state === "blocked" && (
        <ConfirmDialog title="Leave without saving?" confirmLabel="Discard changes" cancelLabel="Keep editing" onConfirm={() => blocker.proceed()} onCancel={() => blocker.reset()}>
          <p>Your changes to this receipt haven't been saved.</p>
        </ConfirmDialog>
      )}
    </>
  );
}

function ReceiptImage({ id, rawText }: { id: string; rawText: string }) {
  const [failed, setFailed] = useState(false);
  const url = api.imageUrl(id);
  return (
    <div className="evidence">
      {failed
        ? <p className="evidence-missing">The image couldn't be loaded.</p>
        : (
          <a href={url} target="_blank" rel="noreferrer" className="evidence-image">
            <img src={url} alt="Scanned receipt" onError={() => setFailed(true)} />
            <span>Open full size</span>
          </a>
        )}
      <details>
        <summary>Text read from the image</summary>
        <pre tabIndex={0}>{rawText || "No text."}</pre>
      </details>
    </div>
  );
}
