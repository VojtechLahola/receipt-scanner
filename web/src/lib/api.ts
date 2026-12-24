import type { ApiError, Receipt, ReceiptInput, ReceiptSummary, Stats, User } from "@receipt-scanner/shared";

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "HttpError";
  }
}

let onSessionExpired: () => void = () => {};
export function setSessionExpiredHandler(handler: () => void): void {
  onSessionExpired = handler;
}

interface Options {
  method?: string;
  json?: unknown;
  body?: BodyInit;
  signal?: AbortSignal;
  /** Set for calls where 401 is an ordinary answer, not an expired session. */
  expect401?: boolean;
}

async function request<T>(path: string, { method = "GET", json, body, signal, expect401 }: Options = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: json === undefined ? undefined : { "Content-Type": "application/json" },
      body: json === undefined ? body : JSON.stringify(json),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new HttpError(0, "Can't reach the server. Check your connection and try again.");
  }
  if (!response.ok) {
    if (response.status === 401 && !expect401) onSessionExpired();
    const data = (await response.json().catch(() => null)) as ApiError | null;
    throw new HttpError(response.status, data?.error ?? `The server couldn't complete this (error ${response.status}). Try again.`);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

const receiptPath = (id: string) => `/receipts/${encodeURIComponent(id)}`;

export const api = {
  me: (signal?: AbortSignal) => request<{ user: User }>("/auth/me", { signal, expect401: true }),
  login: (email: string, password: string) =>
    request<{ user: User }>("/auth/login", { method: "POST", json: { email, password }, expect401: true }),
  register: (email: string, password: string) =>
    request<{ user: User }>("/auth/register", { method: "POST", json: { email, password }, expect401: true }),
  logout: () => request<void>("/auth/logout", { method: "POST", expect401: true }),

  receipts: (month: string | null, signal?: AbortSignal) =>
    request<{ receipts: ReceiptSummary[] }>(`/receipts${month ? `?month=${month}` : ""}`, { signal }),
  receipt: (id: string, signal?: AbortSignal) => request<{ receipt: Receipt }>(receiptPath(id), { signal }),
  scan: (file: File, signal?: AbortSignal) => {
    const body = new FormData();
    body.append("file", file);
    return request<{ receipt: Receipt }>("/receipts", { method: "POST", body, signal });
  },
  confirm: (id: string, input: ReceiptInput) => request<{ receipt: Receipt }>(receiptPath(id), { method: "PUT", json: input }),
  remove: (id: string) => request<void>(receiptPath(id), { method: "DELETE" }),
  imageUrl: (id: string) => `/api${receiptPath(id)}/image`,

  stats: (month: string, currency: string | null, signal?: AbortSignal) => {
    const query = new URLSearchParams({ month });
    if (currency) query.set("currency", currency);
    return request<{ stats: Stats }>(`/stats?${query}`, { signal });
  },
};

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}
