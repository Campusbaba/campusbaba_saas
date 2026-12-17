import "./setup-env";
import assert from "assert";
import fs from "fs";
import os from "os";
import path from "path";
import { RlsTenantStore } from "../src/infrastructure/persistence/postgres/rlsTransaction";
import { DurabilityService } from "../src/application/services/DurabilityService";
import { PostgresPersistenceAdapter } from "../src/infrastructure/persistence/postgres/PostgresPersistenceAdapter";
import { PgliteSqlClient } from "../src/infrastructure/persistence/postgres/SqlClient";
import { AppendOnlyAuditAdapter } from "../src/infrastructure/system/system.adapters";
import { mapCollection } from "../src/shared/durableMap";
import { TestSuite } from "./harness";

/**
 * Real PostgreSQL (PGlite) tests: durability across restarts and FORCE RLS enforcement.
 */
export async function runPersistenceTests(t: TestSuite) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cb-pglite-"));

  async function boot() {
    const sql = await PgliteSqlClient.open(dir);
    const persistence = new PostgresPersistenceAdapter(sql, { rlsRole: "app_user" });
    const store = new RlsTenantStore();
    const audit = new AppendOnlyAuditAdapter();
    const platformMap = new Map<string, any>();
    const durability = new DurabilityService({
      persistence,
      rlsStore: store,
      audit,
      listTenantKeys: () => ["alpha", "beta"],
    });
    durability.register(mapCollection("test.platform", platformMap));
    const started = await durability.start({ flushIntervalMs: 0 });
    return { sql, persistence, store, audit, platformMap, durability, started };
  }

  await t.run("Persistence (PGlite/Postgres)", "Data written before a restart is fully restored after it", async () => {
    const a = await boot();
    assert.strictEqual(a.started.restored, false);
    RlsTenantStore.runWithTenantContext({ tenantId: "alpha" }, () => {
      a.store.insert("students", { id: "s1", firstName: "Rahim" });
      a.store.insert("tenant_sequences", { id: "student", seq: 7 });
    });
    RlsTenantStore.runWithTenantContext({ tenantId: "beta" }, () => {
      a.store.insert("students", { id: "s1", firstName: "Karim" }); // same id, other tenant
      a.store.insert("tenant_sequences", { id: "student", seq: 3 });
    });
    a.platformMap.set("p1", { name: "Plan", createdAt: new Date("2026-01-02T03:04:05.000Z") });
    await a.audit.record({ action: "test.event", entityType: "Test", tenantId: "alpha" });
    // In-place mutation of a row that was read must also be captured
    RlsTenantStore.runWithTenantContext({ tenantId: "alpha" }, () => {
      const row = a.store.findById<any>("students", "s1");
      row.phone = "01700000000";
    });
    await a.durability.stop();

    const b = await boot();
    assert.strictEqual(b.started.restored, true);
    assert.strictEqual(b.started.tenantRows, 4);
    RlsTenantStore.runWithTenantContext({ tenantId: "alpha" }, () => {
      const s = b.store.findById<any>("students", "s1");
      assert.strictEqual(s.firstName, "Rahim");
      assert.strictEqual(s.phone, "01700000000");
      assert.strictEqual(b.store.findById<any>("tenant_sequences", "student").seq, 7);
    });
    RlsTenantStore.runWithTenantContext({ tenantId: "beta" }, () => {
      assert.strictEqual(b.store.findById<any>("students", "s1").firstName, "Karim");
      assert.strictEqual(b.store.findById<any>("tenant_sequences", "student").seq, 3);
    });
    assert.ok(b.platformMap.get("p1").createdAt instanceof Date, "Dates are revived");
    assert.strictEqual((await b.audit.query({ action: "test.event" })).length, 1);

    // Deletes persist too
    RlsTenantStore.runWithTenantContext({ tenantId: "beta" }, () => b.store.deleteById("students", "s1"));
    await b.durability.stop();
    const c = await boot();
    RlsTenantStore.runWithTenantContext({ tenantId: "beta" }, () => {
      assert.strictEqual(c.store.findById("students", "s1"), null);
    });
    await c.durability.stop();
  });

  await t.run("Persistence (PGlite/Postgres)", "FORCE RLS: app_user sees only the tenant in app.current_tenant and cannot write across tenants", async () => {
    const sql = await PgliteSqlClient.open(dir);
    try {
      const asTenant = (tenant: string | null, q: string, params: unknown[] = []) =>
        sql.transaction(async (tx) => {
          await tx.query("SET LOCAL ROLE app_user");
          if (tenant) await tx.query("SELECT set_config('app.current_tenant', $1, true)", [tenant]);
          return tx.query(q, params);
        });

      const alphaRows = await asTenant("alpha", "SELECT DISTINCT tenant_id FROM tenant_records");
      assert.deepStrictEqual(alphaRows.rows.map((r: any) => r.tenant_id), ["alpha"]);

      const noContext = await asTenant(null, "SELECT count(*)::int AS n FROM tenant_records");
      assert.strictEqual(noContext.rows[0].n, 0, "no tenant context => zero rows");

      await assert.rejects(
        asTenant(
          "alpha",
          "INSERT INTO tenant_records(tenant_id, table_name, id, data) VALUES ('beta','students','x','{}')"
        ),
        /row-level security/
      );

      const upd = await asTenant("alpha", "UPDATE tenant_records SET data='{}' WHERE tenant_id='beta' RETURNING id");
      assert.strictEqual(upd.rows.length, 0, "cannot update another tenant's rows");

      // Audit log is append-only
      await assert.rejects(sql.query("UPDATE audit_events SET tenant_id = 'tampered'"), /append-only/);
      await assert.rejects(sql.query("DELETE FROM audit_events"), /append-only/);
      const audit = await sql.query("SELECT tenant_id FROM audit_events");
      assert.strictEqual(audit.rows.length, 1);
      assert.strictEqual((audit.rows[0] as any).tenant_id, "alpha");
    } finally {
      await sql.close();
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {
        /* Windows may hold WASM file handles briefly; temp dir is cleaned by the OS */
      }
    }
  });
}
