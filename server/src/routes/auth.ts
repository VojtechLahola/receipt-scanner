import { randomBytes } from "node:crypto";
import type { User } from "@receipt-scanner/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { requireUser, SESSION_COOKIE } from "../auth.js";
import type { Pool } from "../db.js";
import { HttpError } from "../errors.js";
import { hashPassword, verifyPassword } from "../passwords.js";
import { loginSchema, parseInput, registerSchema } from "../schemas.js";
import { createSession, deleteSession, SESSION_SECONDS } from "../sessions.js";

interface Options {
  pool: Pool;
  cookieSecure: boolean;
  maxPerMinute: number;
}

export async function authRoutes(app: FastifyInstance, { pool, cookieSecure, maxPerMinute }: Options) {
  const cookieOptions = { path: "/", httpOnly: true, sameSite: "lax", secure: cookieSecure } as const;
  const rateLimited = { config: { rateLimit: { max: maxPerMinute, timeWindow: "1 minute" } } };
  const loggedIn = { onRequest: requireUser(pool) };
  // Compared against when the email is unknown, so the response time doesn't reveal who has an account.
  const dummyHash = await hashPassword(randomBytes(16).toString("hex"));

  async function startSession(reply: FastifyReply, user: User) {
    const token = await createSession(pool, user.id);
    reply.setCookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: SESSION_SECONDS });
  }

  app.post("/register", rateLimited, async (request, reply) => {
    const { email, password } = parseInput(registerSchema, request.body);
    const { rows } = await pool.query<User>(
      `INSERT INTO users (email, password_hash) VALUES ($1, $2)
       ON CONFLICT (email) DO NOTHING RETURNING id, email`,
      [email, await hashPassword(password)],
    );
    const user = rows[0];
    if (!user) throw new HttpError(409, "An account with this email already exists");
    await startSession(reply, user);
    return reply.code(201).send({ user });
  });

  app.post("/login", rateLimited, async (request, reply) => {
    const { email, password } = parseInput(loginSchema, request.body);
    const { rows } = await pool.query<User & { password_hash: string }>(
      "SELECT id, email, password_hash FROM users WHERE email = $1",
      [email],
    );
    const account = rows[0];
    const passwordMatches = await verifyPassword(password, account?.password_hash ?? dummyHash);
    if (!account || !passwordMatches) throw new HttpError(401, "Wrong email or password");
    const user: User = { id: account.id, email: account.email };
    await startSession(reply, user);
    return { user };
  });

  app.post("/logout", loggedIn, async (request, reply) => {
    await deleteSession(pool, request.cookies[SESSION_COOKIE]!);
    return reply.clearCookie(SESSION_COOKIE, cookieOptions).code(204).send();
  });

  app.get("/me", loggedIn, async (request) => ({ user: request.user }));
}
