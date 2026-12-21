import { SuperAdmin } from "../masterModels/SuperAdmin";
import { config } from "./index";
import { container } from "../composition/container";
import { seedBangladeshArchetypeTenants } from "../seed/bdArchetypeSeeds";
import { demoTenants, resetDemoTenant } from "../seed/demoData";
import { RlsTenantStore } from "../infrastructure/persistence/postgres/rlsTransaction";

/**
 * Boots the durable data layer. Fails fast: if the database cannot be reached the
 * process exits instead of silently running on volatile memory.
 */
export const connectDatabase = async (): Promise<void> => {
  const driver = config.database.driver;
  if (driver === "memory" && config.app.nodeEnv !== "test") {
    throw new Error(
      "DB_DRIVER=memory is for unit tests only — data would be lost on restart. Use pglite (dev) or postgres."
    );
  }

  const { restored, tenantRows } = await container.durability.start();
  console.log(
    `✅ Persistence ready (${driver}) — ${restored ? "restored" : "fresh"} state, ${tenantRows} tenant rows loaded`
  );

  // Demo archetype tenants are only seeded into a brand-new development database.
  if (!restored && config.app.nodeEnv !== "production" && container.platformSaas.listAllTenants().length === 0) {
    seedBangladeshArchetypeTenants(container);
    console.log("✅ Seeded Bangladesh institution archetypes (development only)");
  }

  // Demo workspaces that only hold the minimal login seed get the full demo dataset once.
  if (config.app.nodeEnv !== "test") {
    for (const slug of demoTenants()) {
      if (!container.platformSaas.getTenant(slug)) continue;
      const students = RlsTenantStore.runWithTenantContext({ tenantId: slug, tenantSlug: slug }, () => container.rlsStore.findMany("students").length);
      if (students >= 5) continue;
      try {
        const r = await resetDemoTenant(slug);
        console.log(`✅ Demo workspace '${slug}' filled with demo data (${r.students} students, ${r.invoices} invoices, ${r.receipts} receipts) in ${r.durationMs} ms`);
      } catch (e) {
        console.error(`❌ Could not seed demo workspace '${slug}':`, (e as Error).message);
      }
    }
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
