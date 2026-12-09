import { resolve } from "node:path";

function readBoolean(value, fallback) {
  if (value === undefined || value === "") return fallback;
  return value === "true" || value === "1";
}

export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT ?? 3000),
    databaseStorage: env.DATABASE_STORAGE ?? resolve("data/app.sqlite"),
    dbOptimized: readBoolean(env.DB_OPTIMIZED, true),
    tokenTtlHours: Number(env.TOKEN_TTL_HOURS ?? 8),
    notifierUrl: env.NOTIFIER_URL ?? "http://127.0.0.1:4100/notifications",
    notifierTimeoutMs: Number(env.NOTIFIER_TIMEOUT_MS ?? 1500),
    notifierMaxAttempts: Number(env.NOTIFIER_MAX_ATTEMPTS ?? 3),
    clientDist: resolve(env.CLIENT_DIST ?? "client/dist"),
  };
}
