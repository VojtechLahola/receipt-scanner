import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import type { ReceiptInput } from "@receipt-scanner/shared";
import Fastify, { type FastifyError, type FastifyInstance } from "fastify";
import type { Pool } from "./db.js";
import { HttpError } from "./errors.js";
import { createImageStore } from "./images.js";
import { authRoutes } from "./routes/auth.js";
import { receiptRoutes } from "./routes/receipts.js";
import { statsRoutes } from "./routes/stats.js";
import type { ScanReceipt } from "./scan.types.js";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export interface AppOptions {
  pool: Pool;
  scanReceipt: ScanReceipt;
  validateReceipt: (input: ReceiptInput) => string[];
  /** Must exist already. */
  uploadDir: string;
  cookieSecure?: boolean;
  trustProxy?: boolean;
  /** Folder with the built frontend. Leave out to serve only the API. */
  webDir?: string;
  /** Requests per minute: login and register per IP address, uploads per user. */
  rateLimits?: { auth: number; upload: number };
  logger?: boolean;
}

/** Everything the app depends on is passed in, so tests can use a fake scanner. */
export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const { pool, rateLimits = { auth: 10, upload: 10 } } = options;
  const app = Fastify({ logger: options.logger ?? false, trustProxy: options.trustProxy ?? false });

  app.setErrorHandler<FastifyError | HttpError>((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) {
      // Details may reveal internals, so they go to the log and not to the user.
      request.log.error(error);
      return reply.code(500).send({ error: "Something went wrong. Please try again." });
    }
    const tooLarge = "code" in error && error.code === "FST_REQ_FILE_TOO_LARGE";
    return reply.code(status).send({ error: tooLarge ? "The image is larger than 10 MB" : error.message });
  });

  app.addHook("onRequest", async (_request, reply) => {
    reply.header("X-Content-Type-Options", "nosniff");
  });

  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5 } });

  app.get("/api/health", async () => {
    await pool.query("SELECT 1");
    return { ok: true };
  });
  await app.register(authRoutes, {
    prefix: "/api/auth",
    pool,
    cookieSecure: options.cookieSecure ?? false,
    maxPerMinute: rateLimits.auth,
  });
  await app.register(receiptRoutes, {
    prefix: "/api/receipts",
    pool,
    images: createImageStore(options.uploadDir),
    scanReceipt: options.scanReceipt,
    validateReceipt: options.validateReceipt,
    maxUploadsPerMinute: rateLimits.upload,
  });
  await app.register(statsRoutes, { prefix: "/api/stats", pool });

  const { webDir } = options;
  if (webDir) await app.register(fastifyStatic, { root: webDir });

  app.setNotFoundHandler((request, reply) => {
    // Pages such as /receipts/123 exist only in the frontend's router, so send its index.html.
    const isPage = request.method === "GET" && !/^\/(api|assets)(\/|\?|$)/.test(request.url);
    if (webDir && isPage) reply.sendFile("index.html");
    else reply.code(404).send({ error: "Not found" });
  });

  return app;
}
