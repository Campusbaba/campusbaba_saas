import fs from "fs";
import path from "path";
import { Pool } from "pg";
import {
  AuditRecordWrite,
  PersistencePort,
  PersistenceSnapshot,
  PlatformRecordChange,
  TenantRowChange,
} from "../../ports/PersistencePort";
import { MemoryPersistenceAdapter } from "./memory/MemoryPersistenceAdapter";
import { PostgresPersistenceAdapter } from "./postgres/PostgresPersistenceAdapter";
import { PgliteSqlClient, PgPoolSqlClient } from "./postgres/SqlClient";

export interface PersistenceConfig {
  driver: "memory" | "pglite" | "postgres";
  url: string;
  adminUrl: string;
  poolMax: number;
  ssl: boolean;
  pgliteDataDir: string;
  rlsRole: string;
  allowMissingRlsRole?: boolean;
}

/**
 * Defers opening the database until init() so the composition root can stay synchronous.
 */
class LazyPersistenceAdapter implements PersistencePort {
  private inner: PersistencePort | null = null;
  constructor(private readonly cfg: PersistenceConfig) {}

  get driverName() {
    return this.cfg.driver;
  }

  private get db(): PersistencePort {
    if (!this.inner) throw new Error("Persistence not initialised: call init() first");
    return this.inner;
  }

  async init(): Promise<void> {
    if (this.inner) return;
    const c = this.cfg;
    if (c.driver === "memory") {
      this.inner = new MemoryPersistenceAdapter();
    } else if (c.driver === "pglite") {
      const dir = path.resolve(c.pgliteDataDir);
      fs.mkdirSync(dir, { recursive: true });
      const sql = await PgliteSqlClient.open(dir);
      this.inner = new PostgresPersistenceAdapter(sql, { rlsRole: c.rlsRole });
    } else {
      const ssl = c.ssl ? { rejectUnauthorized: false } : false;
      const sql = new PgPoolSqlClient(
        new Pool({ connectionString: c.url, max: c.poolMax, ssl, connectionTimeoutMillis: 10000 })
      );
      const adminSql =
        c.adminUrl && c.adminUrl !== c.url
          ? new PgPoolSqlClient(new Pool({ connectionString: c.adminUrl, max: 2, ssl, connectionTimeoutMillis: 10000 }))
          : undefined;
      this.inner = new PostgresPersistenceAdapter(sql, {
        rlsRole: c.rlsRole,
        migrationSql: adminSql,
        allowMissingRlsRole: c.allowMissingRlsRole,
      });
    }
    await this.inner.init();
  }

  loadPlatform(): Promise<PersistenceSnapshot> {
    return this.db.loadPlatform();
  }
  loadTenantRows(tenantId: string) {
    return this.db.loadTenantRows(tenantId);
  }
  writeTenantChanges(changes: TenantRowChange[]) {
    return changes.length ? this.db.writeTenantChanges(changes) : Promise.resolve();
  }
  writePlatformChanges(changes: PlatformRecordChange[]) {
    return changes.length ? this.db.writePlatformChanges(changes) : Promise.resolve();
  }
  appendAudit(records: AuditRecordWrite[]) {
    return records.length ? this.db.appendAudit(records) : Promise.resolve();
  }
  ping() {
    return this.inner ? this.inner.ping() : Promise.resolve(false);
  }
  async close() {
    if (this.inner) await this.inner.close();
    this.inner = null;
  }
}

export function createPersistence(cfg: PersistenceConfig): PersistencePort {
  return new LazyPersistenceAdapter(cfg);
}
