/**
 * Standalone one-time demo database seeder (PostgreSQL / Supabase Cloud).
 *
 * Usage:
 *   npm run seed:demo              # Seed Supabase PostgreSQL (DATABASE_URL) once (idempotent)
 *   npm run seed:demo -- --force   # Wipe & re-seed the demo workspace even if already populated
 *
 * Because data is persisted into Supabase PostgreSQL once here, server startup (`npm start` / `npm run dev`)
 * does NOT re-seed on every boot — keeping Render/production startup fast and low-memory.
 */
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

const args = new Set(process.argv.slice(2));
const force = args.has("--force");

process.env.DB_DRIVER = "postgres";
if (
  !process.env.DB_SSL &&
  process.env.DATABASE_URL &&
  !process.env.DATABASE_URL.includes("localhost") &&
  !process.env.DATABASE_URL.includes("127.0.0.1")
) {
  process.env.DB_SSL = "true";
}

// Ensure DEMO_TENANTS defaults to "demo" when running this explicit seed command
if (process.env.DEMO_TENANTS === undefined) {
  process.env.DEMO_TENANTS = "demo";
}

async function main() {
  // Import after CLI flags have adjusted env vars
  const { config } = await import("../src/config");
  const { container } = await import("../src/composition/container");
  const { SuperAdmin } = await import("../src/masterModels/SuperAdmin");
  const { seedBangladeshArchetypeTenants } = await import("../src/seed/bdArchetypeSeeds");
  const { demoTenants, resetDemoTenant } = await import("../src/seed/demoData");
  const { RlsTenantStore } = await import("../src/infrastructure/persistence/postgres/rlsTransaction");

  const driver = config.database.driver;
  if (driver !== "postgres") {
    throw new Error("Demo seeder requires DB_DRIVER=postgres with a valid Supabase DATABASE_URL.");
  }

  console.log(`🌱 Seeding CampusBaba demo database (driver=${driver}, force=${force})...`);
  const startedAt = Date.now();
  const { restored, tenantRows } = await container.durability.start({ flushIntervalMs: 0 });
  console.log(
    `📦 Persistence opened (${driver}) — ${restored ? `restored ${tenantRows} existing tenant rows` : "fresh database"}`
  );

  // 1. Seed the 5 Bangladesh archetype organizations if not already registered
  if (container.platformSaas.listAllTenants().length === 0) {
    seedBangladeshArchetypeTenants(container);
    console.log("✅ Seeded 5 Bangladesh institution archetypes (demo, dhakamodel, chittagongcollege, darululoom, udvashbatch)");
  } else {
    console.log(
      `ℹ️  Archetype tenants already present (${container.platformSaas.listAllTenants().length} tenants) — keeping existing tenants`
    );
  }

  // 2. Fill configured demo workspaces with full realistic dataset (150 students, invoices, receipts, attendance, marks)
  for (const slug of demoTenants()) {
    if (!container.platformSaas.getTenant(slug)) continue;
    const existingStudents = RlsTenantStore.runWithTenantContext(
      { tenantId: slug, tenantSlug: slug },
      () => container.rlsStore.findMany("students").length
    );
    if (!force && existingStudents >= 5) {
      console.log(
        `⏭️  Demo workspace '${slug}' already seeded (${existingStudents} students) — skipping (pass --force to reset)`
      );
      continue;
    }
    const r = await resetDemoTenant(slug);
    console.log(
      `✅ Seeded demo workspace '${slug}': ${r.students} students, ${r.teachers} teachers, ${r.invoices} invoices, ${r.receipts} receipts, ${r.marks} marks (${r.durationMs} ms)`
    );
  }

  // 3. Ensure bootstrap platform owner exists if configured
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

  // 4. Flush all changes cleanly and close DB
  await container.durability.stop();
  console.log(`🎉 Demo database seed complete in ${Date.now() - startedAt} ms. Server startups will now load this persisted data directly.`);
}

main().catch((err) => {
  console.error("❌ Demo seed failed:", err?.message || err);
  process.exit(1);
});
