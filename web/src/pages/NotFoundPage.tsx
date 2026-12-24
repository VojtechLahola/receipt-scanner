import { Link } from "react-router";
import { usePageTitle } from "../components/usePageTitle";

export function NotFoundPage() {
  usePageTitle("Page not found");
  return (
    <div className="empty">
      <h1>Page not found</h1>
      <p>The address may be mistyped, or the receipt was deleted.</p>
      <Link className="button" to="/">Go to overview</Link>
    </div>
  );
}

export function CrashPage() {
  return (
    <main className="page empty">
      <h1>This screen stopped working</h1>
      <p>Saved receipts are not affected. Reload to continue.</p>
      <button type="button" className="button" onClick={() => window.location.reload()}>Reload</button>
    </main>
  );
}
