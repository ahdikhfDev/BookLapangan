import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

// Load apps/api/.env regardless of whether we run from src (tsx) or dist (node).
const envPath = fileURLToPath(new URL("../.env", import.meta.url));
if (existsSync(envPath)) dotenv.config({ path: envPath });
dotenv.config();

const booleanString = z
  .union([z.boolean(), z.string()])
  .transform((value) =>
    typeof value === "boolean" ? value : ["1", "true", "yes", "on"].includes(value.toLowerCase()),
  );

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_BASE_URL: z.string().url().default("http://localhost:5173"),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  VENUE_TIMEZONE: z.string().default("Asia/Jakarta"),

  SESSION_SECRET: z.string().min(32, "SESSION_SECRET minimal 32 karakter"),
  SEED_ADMIN_EMAIL: z.string().email().default("admin@arenaku.local"),
  SEED_ADMIN_PASSWORD: z.string().default("arenaku-admin-2026"),
  SEED_STAFF_EMAIL: z.string().email().default("staff@arenaku.local"),
  SEED_STAFF_PASSWORD: z.string().default("arenaku-staff-2026"),

  MIDTRANS_MOCK: booleanString.default(true),
  MIDTRANS_IS_PRODUCTION: booleanString.default(false),
  MIDTRANS_SERVER_KEY: z.string().default(""),
  MIDTRANS_CLIENT_KEY: z.string().default(""),

  WAHA_MOCK: booleanString.default(true),
  WAHA_BASE_URL: z.string().default(""),
  WAHA_API_KEY: z.string().default(""),
  WAHA_SESSION: z.string().default("arenaku"),
  WAHA_WEBHOOK_SECRET: z.string().default(""),

  CRON_SECRET: z.string().default("dev-cron-secret"),
  LOG_LEVEL: z.string().default("info"),
  BACKUP_DIR: z.string().default("./backup"),
  WORKER_ENABLED: booleanString.default(true),
  SEND_DELAY_MS: z.coerce.number().int().min(0).default(1000),
  BOOKING_HOLD_MINUTES: z.coerce.number().int().positive().default(15),
});

export type Env = z.infer<typeof envSchema>;

function parseEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return parsed.data;
}

export const env = parseEnv();
export const isProduction = env.NODE_ENV === "production";
export const isTest = env.NODE_ENV === "test";
export const midtransMock = env.MIDTRANS_MOCK || env.MIDTRANS_SERVER_KEY.length === 0;
export const wahaMock = env.WAHA_MOCK || env.WAHA_BASE_URL.length === 0;
