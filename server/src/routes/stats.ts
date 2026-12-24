import type { FastifyInstance } from "fastify";
import { requireUser } from "../auth.js";
import type { Pool } from "../db.js";
import { parseInput, statsQuerySchema } from "../schemas.js";
import { getStats } from "../stats.repo.js";

export async function statsRoutes(app: FastifyInstance, { pool }: { pool: Pool }) {
  app.get("/", { onRequest: requireUser(pool) }, async (request) => {
    const query = parseInput(statsQuerySchema, request.query);
    const currentMonth = new Date().toISOString().slice(0, 7);
    return { stats: await getStats(pool, request.user.id, query.month ?? currentMonth, query.currency) };
  });
}
