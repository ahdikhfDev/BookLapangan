import { createServer } from "node:http";
import { createApp } from "./app.js";
import { env } from "./env.js";
import { logger } from "./lib/logger.js";
import { initDatabase, prisma } from "./lib/db.js";
import { startWorker, stopWorker } from "./jobs/worker.js";

async function main() {
  await initDatabase();
  const app = createApp();
  const server = createServer(app);

  server.listen(env.PORT, () => {
    logger.info(
      {
        port: env.PORT,
        env: env.NODE_ENV,
        appBaseUrl: env.APP_BASE_URL,
        midtransMode: env.MIDTRANS_MOCK ? "mock" : "live",
        wahaMode: env.WAHA_MOCK ? "mock" : "live",
      },
      "Arenaku API listening",
    );
  });

  startWorker();

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "shutting down");
    stopWorker();
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error) => {
  logger.error({ err: error }, "failed to start server");
  process.exit(1);
});
