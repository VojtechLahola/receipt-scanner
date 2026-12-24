import type { User } from "@receipt-scanner/shared";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, errorMessage, HttpError, setSessionExpiredHandler } from "./lib/api";

interface Session {
  /** undefined while the session is being checked, null when logged out. */
  user: User | null | undefined;
  expired: boolean;
  error: string | null;
  signIn: (user: User) => void;
  signOut: () => void;
  retry: () => void;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setExpired(true);
      setUser(null);
    });
    return () => setSessionExpiredHandler(() => {});
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    api.me(controller.signal).then(
      (result) => !controller.signal.aborted && setUser(result.user),
      (reason: unknown) => {
        if (controller.signal.aborted) return;
        if (reason instanceof HttpError && reason.status === 401) setUser(null);
        else setError(errorMessage(reason));
      },
    );
    return () => controller.abort();
  }, [attempt]);

  const signIn = useCallback((next: User) => {
    setExpired(false);
    setUser(next);
  }, []);
  const signOut = useCallback(() => {
    setExpired(false);
    setUser(null);
  }, []);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const value = useMemo(() => ({ user, expired, error, signIn, signOut, retry }), [user, expired, error, signIn, signOut, retry]);
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession needs a SessionProvider");
  return session;
}
