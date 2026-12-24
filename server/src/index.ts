import { mkdir } from "node:fs/promises";
import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createPool } from "./db.js";
import { runMigrations } from "./migrate.js";
import { scanReceipt, validateReceipt } from "./scan/index.js";

const config = loadConfig(process.env);

const pool = createPool(config.databaseUrl);
// Without this listener, a dropped idle connection would crash the process.
pool.on("error", (error) => console.error("Idle database connection failed:", error.message));

await runMigrations(pool);
await mkdir(config.uploadDir, { recursive: true });

const app = await buildApp({ ...config, pool, scanReceipt, validateReceipt, logger: true });

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 10_000).unref(); // don't hang forever on a stuck request
  await app.close(); // stops accepting requests and waits for the running ones
  await pool.end();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

await app.listen({ host: config.host, port: config.port });
