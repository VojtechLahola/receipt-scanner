import type { User } from "@receipt-scanner/shared";
import type { FastifyRequest } from "fastify";
import type { Pool } from "./db.js";
import { HttpError } from "./errors.js";
import { findSessionUser } from "./sessions.js";

export const SESSION_COOKIE = "sid";

declare module "fastify" {
  interface FastifyRequest {
    /** Set by requireUser, so it is only available on routes that use that hook. */
    user: User;
  }
}

/** Hook that lets only logged-in users through. */
export function requireUser(pool: Pool) {
  return async (request: FastifyRequest) => {
    const token = request.cookies[SESSION_COOKIE];
    const user = token ? await findSessionUser(pool, token) : undefined;
    if (!user) throw new HttpError(401, "Please log in");
    request.user = user;
  };
}
