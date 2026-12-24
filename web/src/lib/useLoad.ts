import { useCallback, useEffect, useState } from "react";
import { errorMessage, HttpError } from "./api";

interface State<T> { data: T | null; error: string | null; status: number | null; loading: boolean }

/** Loads data when `load` changes. The previous data stays visible meanwhile, so screens don't flash empty. */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<State<T>>({ data: null, error: null, status: null, loading: true });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ ...previous, error: null, loading: true }));
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ data, error: null, status: null, loading: false });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ data: null, error: errorMessage(error), status: error instanceof HttpError ? error.status : null, loading: false });
      },
    );
    return () => controller.abort();
  }, [load, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
