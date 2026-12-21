import { SuperAdmin } from "../masterModels/SuperAdmin";
import { config } from "./index";
import { container } from "../composition/container";
import { seedBangladeshArchetypeTenants } from "../seed/bdArchetypeSeeds";

/**
 * Boots the durable data layer. Fails fast: if the database cannot be reached the
 * process exits instead of silently running on volatile memory.
 *
 * Heavy demo data seeding is intentionally handled out-of-band via `npm run seed:demo`
 * so server startups stay fast and low-memory (never re-seeding on every boot).
 */
export const connectDatabase = async (): Promise<void> => {
  const driver = config.database.driver;
  const allowRenderMemory = config.app.isRender && config.app.nodeEnv !== "production";
  if (driver === "memory" && config.app.nodeEnv !== "test" && !allowRenderMemory) {
    throw new Error(
      "DB_DRIVER=memory is for unit tests only — data would be lost on restart. Use pglite (dev) or postgres."
    );
  }
  if (driver === "memory" && allowRenderMemory) {
    console.warn(
      "⚠️  Render detected without DATABASE_URL: skipping embedded PGlite WASM (>400MiB RSS) and using in-memory store to fit within 512MiB. Set DATABASE_URL + DB_DRIVER=postgres for durable PostgreSQL persistence."
    );
  }

  const rssBefore = Math.round(process.memoryUsage().rss / 1024 / 1024);
  console.log(`🔄 Initializing persistence (driver=${driver}, env=${config.app.nodeEnv}, rss=${rssBefore}MB)...`);
  const { restored, tenantRows } = await container.durability.start();
  const rssAfter = Math.round(process.memoryUsage().rss / 1024 / 1024);
  console.log(
    `✅ Persistence ready (${driver}) — ${restored ? "restored" : "fresh"} state, ${tenantRows} tenant rows loaded (rss=${rssAfter}MB)`
  );

  // On ephemeral Render memory fallback (no DATABASE_URL yet), seed only lightweight login archetypes (~25 rows)
  // so login works immediately without heavy 15k-row demo seeding.
  if (driver === "memory" && allowRenderMemory && container.platformSaas.listAllTenants().length === 0) {
    seedBangladeshArchetypeTenants(container);
    console.log("✅ Seeded lightweight login archetypes for Render preview");
  } else if (!restored && config.app.nodeEnv !== "production" && container.platformSaas.listAllTenants().length === 0) {
    console.log("ℹ️  Database is empty — run 'npm run seed:demo' once to seed demo workspaces and sample data.");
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
