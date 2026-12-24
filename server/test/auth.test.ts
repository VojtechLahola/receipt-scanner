import { createHash } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { signUp, startTestApp, type TestApp } from "./helpers.js";

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({ cookieSecure: true });
});
afterAll(() => t.stop());

const post = (url: string, payload: object) => t.app.inject({ method: "POST", url, payload });

test("register, me, logout, login", async () => {
  const client = await signUp(t.app, " Jana@Example.com ");
  expect((await client("GET", "/api/auth/me")).json().user.email).toBe("jana@example.com");

  expect((await client("POST", "/api/auth/logout")).statusCode).toBe(204);
  expect((await client("GET", "/api/auth/me")).statusCode).toBe(401);

  const login = await post("/api/auth/login", { email: "JANA@example.com", password: "correct horse" });
  expect(login.statusCode).toBe(200);
  expect(login.json()).toEqual({ user: { id: expect.any(String), email: "jana@example.com" } });
});

test("the cookie is protected and only its hash is stored", async () => {
  const response = await post("/api/auth/register", { email: "cookie@example.com", password: "correct horse" });
  const cookie = response.cookies[0]!;
  expect(cookie).toMatchObject({ name: "sid", httpOnly: true, sameSite: "Lax", secure: true, path: "/" });
  expect(cookie.maxAge).toBe(30 * 24 * 60 * 60);

  const hash = createHash("sha256").update(cookie.value).digest();
  const { rowCount } = await t.pool.query("SELECT 1 FROM sessions WHERE token_hash = $1", [hash]);
  expect(rowCount).toBe(1);
});

test("rejects bad input, taken emails and wrong passwords", async () => {
  await signUp(t.app, "taken@example.com");
  const password = "correct horse";
  expect((await post("/api/auth/register", { email: "TAKEN@example.com", password })).statusCode).toBe(409);
  expect((await post("/api/auth/register", { email: "nope", password })).statusCode).toBe(400);
  expect((await post("/api/auth/register", { email: "a@example.com", password: "short" })).statusCode).toBe(400);

  const wrongPassword = await post("/api/auth/login", { email: "taken@example.com", password: "wrong" });
  const unknownEmail = await post("/api/auth/login", { email: "who@example.com", password: "wrong" });
  expect(wrongPassword.statusCode).toBe(401);
  expect(unknownEmail.statusCode).toBe(401);
  expect(unknownEmail.json()).toEqual(wrongPassword.json());
});

test("an expired session no longer works", async () => {
  const client = await signUp(t.app, "expired@example.com");
  await t.pool.query(
    `UPDATE sessions SET expires_at = now() - interval '1 second'
     WHERE user_id = (SELECT id FROM users WHERE email = 'expired@example.com')`,
  );
  expect((await client("GET", "/api/auth/me")).statusCode).toBe(401);
});

test("everything else needs a login", async () => {
  for (const url of ["/api/auth/me", "/api/receipts", "/api/receipts/x/image", "/api/stats"]) {
    expect((await t.app.inject(url)).statusCode, url).toBe(401);
  }
  expect((await t.app.inject("/api/health")).json()).toEqual({ ok: true });
  expect((await t.app.inject("/api/unknown")).json()).toEqual({ error: "Not found" });
});

test("login attempts are rate limited", async () => {
  const limited = await startTestApp({ rateLimits: { auth: 2, upload: 2 } });
  try {
    const attempt = () =>
      limited.app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "a", password: "b" } });
    expect((await attempt()).statusCode).toBe(401);
    expect((await attempt()).statusCode).toBe(401);
    const blocked = await attempt();
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toEqual({ error: expect.any(String) });
  } finally {
    await limited.stop();
  }
});
