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

    const server = app.listen(PORT, "0.0.0.0", () => {
      const rssMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
      console.log(`🚀 Server is running on port ${PORT} (rss=${rssMb}MB)`);
      console.log(`📝 Environment: ${config.app.nodeEnv} | DB: ${config.database.driver}`);
      console.log(`🔗 API: http://localhost:${PORT}/api/v1`);
      console.log(`💚 Health: http://localhost:${PORT}/health`);
    });

    const shutdown = async (signal: string) => {
      console.log(`↩️  ${signal} received — flushing state and shutting down`);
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
