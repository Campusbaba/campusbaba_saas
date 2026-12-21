import {
  AuditRecordWrite,
  PersistencePort,
  PersistenceSnapshot,
  PlatformRecordChange,
  TenantRowChange,
} from "../../../ports/PersistencePort";
import { SqlClient, SqlTx } from "./SqlClient";
import { RUNTIME_MIGRATIONS } from "./runtimeMigrations";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;

/** Restores Date objects that were serialised to ISO strings. */
export function reviveDates<T>(value: T): T {
  if (typeof value === "string") {
    return (ISO_DATE.test(value) ? new Date(value) : value) as any;
  }
  if (Array.isArray(value)) {
    return value.map((v) => reviveDates(v)) as any;
  }
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = reviveDates(v);
    }
    return out as T;
  }
  return value;
}

/** JSON-safe clone (drops functions/undefined, Dates -> ISO strings). */
export function toJsonValue(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value ?? null));
}

/**
 * PostgreSQL persistence (node-postgres in production, PGlite in dev/tests).
 * Tenant reads/writes always run as the non-privileged RLS role with
 * `app.current_tenant` set via SET LOCAL — never as the table owner.
 */
export class PostgresPersistenceAdapter implements PersistencePort {
  readonly driverName: string;
  private useRlsRole = true;

  constructor(
    private readonly sql: SqlClient,
    private readonly opts: { rlsRole: string; migrationSql?: SqlClient; allowMissingRlsRole?: boolean }
  ) {
    this.driverName = sql.kind;
    if (!/^[a-z_][a-z0-9_]{0,62}$/.test(opts.rlsRole)) {
      throw new Error(`Invalid DB_RLS_ROLE '${opts.rlsRole}'`);
    }
  }

  async init(): Promise<void> {
    const admin = this.opts.migrationSql || this.sql;
    await admin.exec(
      "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());"
    );
    const applied = new Set(
      (await admin.query<{ version: string }>("SELECT version FROM schema_migrations")).rows.map(
        (r) => r.version
      )
    );
    for (const m of RUNTIME_MIGRATIONS) {
      if (applied.has(m.version)) continue;
      await admin.transaction(async (tx) => {
        for (const stmt of splitSqlStatements(m.sql(this.opts.rlsRole))) {
          await tx.query(stmt);
        }
        await tx.query("INSERT INTO schema_migrations(version) VALUES ($1)", [m.version]);
      });
    }
    const roleCheck = await this.sql.query<{ ok: number }>(
      "SELECT 1 AS ok FROM pg_roles WHERE rolname = $1",
      [this.opts.rlsRole]
    );
    if (roleCheck.rows.length === 0) {
      if (this.opts.allowMissingRlsRole) {
        this.useRlsRole = false;
        console.warn(
          `⚠️  PostgreSQL role '${this.opts.rlsRole}' not found (managed DB without CREATEROLE); proceeding with session role + app.current_tenant RLS context.`
        );
      } else {
        throw new Error(`Required PostgreSQL RLS role '${this.opts.rlsRole}' does not exist`);
      }
    }
  }

  private async asTenant<T>(tenantId: string, fn: (tx: SqlTx) => Promise<T>): Promise<T> {
    return this.sql.transaction(async (tx) => {
      if (this.useRlsRole) {
        await tx.query(`SET LOCAL ROLE ${this.opts.rlsRole}`);
      }
      await tx.query("SELECT set_config('app.current_tenant', $1, true)", [tenantId]);
      return fn(tx);
    });
  }

  async loadPlatform(): Promise<PersistenceSnapshot> {
    const platform = await this.sql.query<{ collection: string; id: string; data: unknown }>(
      "SELECT collection, id, data FROM platform_records"
    );
    const audit = await this.sql.query<{ id: string; data: Record<string, unknown> }>(
      "SELECT id, data FROM audit_events ORDER BY created_at DESC LIMIT 5000"
    );
    return {
      platform: platform.rows.map((r) => ({ ...r, data: reviveDates(parseJson(r.data)) })),
      audit: audit.rows.map((r) => ({ id: r.id, data: reviveDates(parseJson(r.data)) as any })),
    };
  }

  async loadTenantRows(tenantId: string) {
    return this.asTenant(tenantId, async (tx) => {
      const res = await tx.query<{ table_name: string; id: string; data: unknown }>(
        "SELECT table_name, id, data FROM tenant_records"
      );
      return res.rows.map((r) => ({
        table: r.table_name,
        id: r.id,
        data: reviveDates(parseJson(r.data)) as Record<string, unknown>,
      }));
    });
  }

  async writeTenantChanges(changes: TenantRowChange[]): Promise<void> {
    if (changes.length === 0) return;
    const byTenant = new Map<string, Map<string, TenantRowChange>>();
    for (const c of changes) {
      let map = byTenant.get(c.tenantId);
      if (!map) {
        map = new Map();
        byTenant.set(c.tenantId, map);
      }
      map.set(`${c.table}\u0000${c.id}`, c);
    }

    const CHUNK = 200;
    for (const [tenantId, changeMap] of byTenant) {
      const deletes: TenantRowChange[] = [];
      const upserts: TenantRowChange[] = [];
      for (const c of changeMap.values()) {
        if (c.deleted) deletes.push(c);
        else upserts.push(c);
      }

      for (let i = 0; i < deletes.length; i += CHUNK) {
        const batch = deletes.slice(i, i + CHUNK);
        await this.asTenant(tenantId, async (tx) => {
          await tx.query(
            `DELETE FROM tenant_records AS r
             USING UNNEST($2::text[], $3::text[]) AS d(table_name, id)
             WHERE r.tenant_id = $1 AND r.table_name = d.table_name AND r.id = d.id`,
            [tenantId, batch.map((c) => c.table), batch.map((c) => c.id)]
          );
        });
      }

      for (let i = 0; i < upserts.length; i += CHUNK) {
        const batch = upserts.slice(i, i + CHUNK);
        await this.asTenant(tenantId, async (tx) => {
          await tx.query(
            `INSERT INTO tenant_records (tenant_id, table_name, id, data, updated_at)
             SELECT $1, u.table_name, u.id, u.data, now()
             FROM UNNEST($2::text[], $3::text[], $4::jsonb[]) AS u(table_name, id, data)
             ON CONFLICT (tenant_id, table_name, id)
             DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
            [
              tenantId,
              batch.map((c) => c.table),
              batch.map((c) => c.id),
              batch.map((c) => JSON.stringify(c.data ?? null)),
            ]
          );
        });
      }
    }
  }

  async writePlatformChanges(changes: PlatformRecordChange[]): Promise<void> {
    if (changes.length === 0) return;
    const deduped = new Map<string, PlatformRecordChange>();
    for (const c of changes) deduped.set(`${c.collection}\u0000${c.id}`, c);

    const deletes: PlatformRecordChange[] = [];
    const upserts: PlatformRecordChange[] = [];
    for (const c of deduped.values()) {
      if (c.deleted) deletes.push(c);
      else upserts.push(c);
    }

    const CHUNK = 200;
    for (let i = 0; i < deletes.length; i += CHUNK) {
      const batch = deletes.slice(i, i + CHUNK);
      await this.sql.transaction(async (tx) => {
        await tx.query(
          `DELETE FROM platform_records AS r
           USING UNNEST($1::text[], $2::text[]) AS d(collection, id)
           WHERE r.collection = d.collection AND r.id = d.id`,
          [batch.map((c) => c.collection), batch.map((c) => c.id)]
        );
      });
    }

    for (let i = 0; i < upserts.length; i += CHUNK) {
      const batch = upserts.slice(i, i + CHUNK);
      await this.sql.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO platform_records (collection, id, data, updated_at)
           SELECT u.collection, u.id, u.data, now()
           FROM UNNEST($1::text[], $2::text[], $3::jsonb[]) AS u(collection, id, data)
           ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
          [
            batch.map((c) => c.collection),
            batch.map((c) => c.id),
            batch.map((c) => JSON.stringify(c.data ?? null)),
          ]
        );
      });
    }
  }

  async appendAudit(records: AuditRecordWrite[]): Promise<void> {
    if (records.length === 0) return;
    const CHUNK = 200;
    for (let i = 0; i < records.length; i += CHUNK) {
      const batch = records.slice(i, i + CHUNK);
      await this.sql.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO audit_events (id, tenant_id, data, created_at)
           SELECT u.id, u.tenant_id, u.data, u.created_at
           FROM UNNEST($1::text[], $2::text[], $3::jsonb[], $4::timestamptz[]) AS u(id, tenant_id, data, created_at)
           ON CONFLICT (id) DO NOTHING`,
          [
            batch.map((r) => r.id),
            batch.map((r) => r.tenantId),
            batch.map((r) => JSON.stringify(r.data ?? null)),
            batch.map((r) => r.createdAt.toISOString()),
          ]
        );
      });
    }
  }

  async ping(): Promise<boolean> {
    try {
      await this.sql.query("SELECT 1");
      return true;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await this.sql.close();
    if (this.opts.migrationSql && this.opts.migrationSql !== this.sql) {
      await this.opts.migrationSql.close();
    }
  }
}

function parseJson(v: unknown): unknown {
  return typeof v === "string" ? JSON.parse(v) : v;
}

/** Splits on top-level semicolons, respecting $$-quoted blocks. */
export function splitSqlStatements(sql: string): string[] {
  const out: string[] = [];
  let buf = "";
  let inDollar = false;
  for (let i = 0; i < sql.length; i++) {
    if (sql.startsWith("$$", i)) {
      inDollar = !inDollar;
      buf += "$$";
      i++;
      continue;
    }
    const ch = sql[i];
    if (ch === ";" && !inDollar) {
      if (buf.trim()) out.push(buf.trim());
      buf = "";
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}
