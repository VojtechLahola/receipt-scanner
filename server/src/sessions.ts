import { createHash, randomBytes } from "node:crypto";
import type { User } from "@receipt-scanner/shared";
import type { Pool } from "./db.js";

export const SESSION_SECONDS = 30 * 24 * 60 * 60;

// A fast hash is enough here: the token is 256 random bits, so it can't be guessed.
const hashToken = (token: string) => createHash("sha256").update(token).digest();

export async function createSession(pool: Pool, userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await pool.query("DELETE FROM sessions WHERE expires_at <= now()");
  await pool.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))",
    [hashToken(token), userId, SESSION_SECONDS],
  );
  return token;
}

export async function findSessionUser(pool: Pool, token: string): Promise<User | undefined> {
  const { rows } = await pool.query<User>(
    `SELECT u.id, u.email
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)],
  );
  return rows[0];
}

export async function deleteSession(pool: Pool, token: string): Promise<void> {
  await pool.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
}
