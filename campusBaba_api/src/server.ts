import app from "./app";
import { connectDatabase, disconnectDatabase } from "./config/database";
import { config } from "./config";
import { container } from "./composition/container";
import { registerScheduledJobs } from "./jobs/scheduler";
import { defineTenantJobs } from "./jobs/tenantJobs";

const PORT = config.app.port;

const startServer = async () => {
  try {
    await connectDatabase();
    defineTenantJobs(config.jobs.enabled);
    registerScheduledJobs(container);

    let keepAliveTimer: NodeJS.Timeout | null = null;

    const server = app.listen(PORT, "0.0.0.0", () => {
      const rssMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
      const displayBase =
        config.publicUrls.api && !config.publicUrls.api.includes("localhost")
          ? config.publicUrls.api
          : `http://localhost:${PORT}`;
      console.log(`🚀 Server is running on port ${PORT} (rss=${rssMb}MB)`);
      console.log(`📝 Environment: ${config.app.nodeEnv} | DB: ${config.database.driver}`);
      console.log(`🔗 API: ${displayBase}/api/v1`);
      console.log(`💚 Health: ${displayBase}/health`);

      if (config.app.keepAliveUrl) {
        const minutes = Math.round(config.app.keepAliveIntervalMs / 60_000);
        console.log(`💓 Render keep-alive enabled: pinging ${config.app.keepAliveUrl} every ${minutes} min`);
        keepAliveTimer = setInterval(async () => {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 10_000);
          try {
            const res = await fetch(config.app.keepAliveUrl, {
              method: "GET",
              headers: { "User-Agent": "CampusBaba-KeepAlive/1.0" },
              signal: controller.signal,
            });
            if (!res.ok) {
              console.warn(`⚠️  Keep-alive ping returned HTTP ${res.status}`);
            }
          } catch (err: any) {
            console.warn(`⚠️  Keep-alive ping failed: ${err?.message || err}`);
          } finally {
            clearTimeout(timeout);
          }
        }, config.app.keepAliveIntervalMs);
        keepAliveTimer.unref?.();
      }
    });

    const shutdown = async (signal: string) => {
      console.log(`↩️  ${signal} received — flushing state and shutting down`);
      if (keepAliveTimer) clearInterval(keepAliveTimer);
      server.close();
      try {
        await disconnectDatabase();
      } finally {
        process.exit(0);
      }
    };
    process.on("SIGTERM", () => void shutdown("SIGTERM"));
    process.on("SIGINT", () => void shutdown("SIGINT"));
  } catch (error) {
    console.error("❌ Failed to start server:", error);
    process.exit(1);
  }
};

process.on("unhandledRejection", (err: Error) => {
  console.error("❌ Unhandled Rejection:", err);
  process.exit(1);
});

process.on("uncaughtException", (err: Error) => {
  console.error("❌ Uncaught Exception:", err);
  process.exit(1);
});

startServer();
