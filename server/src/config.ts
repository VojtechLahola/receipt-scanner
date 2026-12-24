import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

// Works from both server/src and server/dist.
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().min(1).default("localhost"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1, "is required"),
  UPLOAD_DIR: z.string().min(1).default("uploads"),
  COOKIE_SECURE: z.stringbool().optional(),
  TRUST_PROXY: z.stringbool().default(false),
});

export function loadConfig(env: NodeJS.ProcessEnv) {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  const values = result.data;
  const isProduction = values.NODE_ENV === "production";
  return {
    host: values.HOST,
    port: values.PORT,
    databaseUrl: values.DATABASE_URL,
    uploadDir: path.resolve(repoRoot, values.UPLOAD_DIR),
    cookieSecure: values.COOKIE_SECURE ?? isProduction,
    trustProxy: values.TRUST_PROXY,
    // In development Vite serves the frontend.
    webDir: isProduction ? path.join(repoRoot, "web", "dist") : undefined,
  };
}
