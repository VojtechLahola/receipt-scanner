import { useEffect, useState } from "react";
import { Navigate } from "react-router";
import { LoadError } from "../components/Feedback";
import { api, errorMessage } from "../lib/api";
import { useSession } from "../session";

/** Logging out is a route, so leaving an edited receipt this way triggers the same unsaved changes warning. */
export function LogoutPage() {
  const { user, signOut } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setError(null);
    api.logout().then(signOut, (reason: unknown) => setError(errorMessage(reason)));
  }, [attempt, signOut]);

  if (user === null) return <Navigate to="/login" replace />;
  return (
    <main className="page">
      {error ? <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} /> : <p role="status">Logging out…</p>}
    </main>
  );
}
