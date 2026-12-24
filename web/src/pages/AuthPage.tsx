import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { usePageTitle } from "../components/usePageTitle";
import { api, errorMessage } from "../lib/api";
import { useSession } from "../session";

const COPY = {
  login: { title: "Log in", busy: "Logging in…", other: "New here?", otherLink: "Create an account", otherPath: "/register" },
  register: { title: "Create account", busy: "Creating account…", other: "Already have an account?", otherLink: "Log in", otherPath: "/login" },
};

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const copy = COPY[mode];
  usePageTitle(copy.title);
  const { user, expired, signIn } = useSession();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={from} replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      signIn((await api[mode](email.trim(), password)).user);
    } catch (reason) {
      setError(errorMessage(reason));
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <div className="auth-intro">
        <p className="auth-name">Receipt Scanner</p>
        <p>Photograph a receipt, check what it says, and see where the month's money went.</p>
      </div>
      <form className="auth-form" onSubmit={submit}>
        <h1>{copy.title}</h1>
        {expired && !error && <p className="notice" role="status">Your session ended. Log in again to continue.</p>}
        {error && <p className="notice notice-error" role="alert">{error}</p>}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
            minLength={mode === "register" ? 8 : undefined}
            aria-describedby={mode === "register" ? "password-hint" : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {mode === "register" && <p className="hint" id="password-hint">At least 8 characters.</p>}
        </div>
        <button className="button button-primary" disabled={busy}>{busy ? copy.busy : copy.title}</button>
        <p>{copy.other} <Link to={copy.otherPath} state={location.state}>{copy.otherLink}</Link></p>
      </form>
    </main>
  );
}
