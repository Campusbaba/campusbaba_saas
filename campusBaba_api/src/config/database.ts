import { SuperAdmin } from "../masterModels/SuperAdmin";
import { config } from "./index";
import { container } from "../composition/container";

/**
 * Boots the durable PostgreSQL (Supabase) data layer. Fails fast: if the
 * database cannot be reached the process exits instead of silently running on
 * volatile memory.
 *
 * Heavy demo data seeding is intentionally handled out-of-band via `npm run seed:demo`
 * so server startups stay fast and low-memory (never re-seeding on every boot).
 */
export const connectDatabase = async (): Promise<void> => {
  const driver = config.database.driver;
  if (driver === "memory" && config.app.nodeEnv !== "test") {
    throw new Error(
      "DB_DRIVER=memory is for unit tests only — configure DATABASE_URL and DB_DRIVER=postgres (Supabase Cloud)."
    );
  }

  const rssBefore = Math.round(process.memoryUsage().rss / 1024 / 1024);
  console.log(`🔄 Initializing persistence (driver=${driver}, env=${config.app.nodeEnv}, rss=${rssBefore}MB)...`);
  const { restored, tenantRows } = await container.durability.start();
  const rssAfter = Math.round(process.memoryUsage().rss / 1024 / 1024);
  console.log(
    `✅ Persistence ready (${driver}) — ${restored ? "restored" : "fresh"} state, ${tenantRows} tenant rows loaded (rss=${rssAfter}MB)`
  );

  if (!restored && config.app.nodeEnv !== "production" && container.platformSaas.listAllTenants().length === 0) {
    console.log("ℹ️  Database is empty — run 'npm run seed:demo' once to seed demo workspaces into Supabase.");
  }

  // First platform owner from SUPERADMIN_BOOTSTRAP_* (only when no platform admin exists yet).
  if (
    (await SuperAdmin.count()) === 0 &&
    config.auth.superAdminBootstrapEmail &&
    config.auth.superAdminBootstrapToken.length >= 12
  ) {
    await SuperAdmin.create({
      name: "Platform Owner",
      email: config.auth.superAdminBootstrapEmail.toLowerCase().trim(),
      password: config.auth.superAdminBootstrapToken,
      isActive: true,
      role: "owner",
      mustChangePassword: true,
    });
    console.log(`✅ Bootstrap platform owner created for ${config.auth.superAdminBootstrapEmail}`);
  }

  await container.durability.flush();
};

export const disconnectDatabase = async (): Promise<void> => {
  await container.durability.stop();
};
