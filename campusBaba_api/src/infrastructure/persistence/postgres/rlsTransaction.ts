import { AsyncLocalStorage } from "async_hooks";
import crypto from "crypto";
import { TENANT_RLS_TABLES, TenantRlsTableName } from "./schema";

export interface RlsRequestContext {
  tenantId: string;
  tenantSlug?: string;
  actorUserId?: string;
  actorRole?: string;
  impersonatedByAdminId?: string;
  requestId: string;
}

export const rlsContextStore = new AsyncLocalStorage<RlsRequestContext>();

/**
 * Tenant row store with PostgreSQL RLS semantics.
 *
 * Rows are held in process for fast synchronous access by the application
 * services and are written through to PostgreSQL (`tenant_records`, FORCE RLS)
 * by the DurabilityService. Keys are tenant-scoped so two tenants can never
 * overwrite each other's rows even when they share an id (e.g. sequence names).
 */
export class RlsTenantStore {
  private readonly tables = new Map<TenantRlsTableName, Map<string, Record<string, any>>>();
  private tracking = false;
  private readonly changeLog = new Map<string, { tenantId: string; table: string; id: string; deleted: boolean }>();
  private readonly touched = new Map<string, { tenantId: string; table: string; id: string }>();
  private readonly persistedHash = new Map<string, string>();

  constructor() {
    for (const table of TENANT_RLS_TABLES) {
      this.tables.set(table, new Map());
    }
  }

  private static key(tenantId: string, id: string): string {
    return `${tenantId}\u0000${id}`;
  }

  private static changeKey(tenantId: string, table: string, id: string): string {
    return `${tenantId}\u0000${table}\u0000${id}`;
  }

  /** Enables change capture (called once durability has hydrated the store). */
  enableChangeTracking(): void {
    this.tracking = true;
  }

  private recordChange(tenantId: string, table: string, id: string, deleted: boolean) {
    if (!this.tracking) return;
    this.changeLog.set(RlsTenantStore.changeKey(tenantId, table, id), { tenantId, table, id, deleted });
  }

  private recordTouch(row: Record<string, any>, table: string) {
    if (!this.tracking || !row) return;
    const k = RlsTenantStore.changeKey(row.tenant_id, table, row.id);
    if (!this.changeLog.has(k)) this.touched.set(k, { tenantId: row.tenant_id, table, id: row.id });
  }

  private static hashRow(row: Record<string, any>): string {
    return crypto.createHash("sha1").update(JSON.stringify(row)).digest("base64");
  }

  /**
   * Returns pending changes: explicit inserts/updates/deletes plus any row that was
   * read during the window and mutated in place by a caller.
   */
  drainChanges(): Array<{ tenantId: string; table: string; id: string; data?: Record<string, any>; deleted?: boolean }> {
    const out: Array<{ tenantId: string; table: string; id: string; data?: Record<string, any>; deleted?: boolean }> = [];
    for (const [k, c] of this.changeLog) {
      const row = this.tables.get(c.table as TenantRlsTableName)?.get(RlsTenantStore.key(c.tenantId, c.id));
      if (c.deleted || !row) {
        this.persistedHash.delete(k);
        out.push({ tenantId: c.tenantId, table: c.table, id: c.id, deleted: true });
      } else {
        this.persistedHash.set(k, RlsTenantStore.hashRow(row));
        out.push({ tenantId: c.tenantId, table: c.table, id: c.id, data: row });
      }
    }
    this.changeLog.clear();
    for (const [k, t] of this.touched) {
      const row = this.tables.get(t.table as TenantRlsTableName)?.get(RlsTenantStore.key(t.tenantId, t.id));
      if (!row) continue;
      const h = RlsTenantStore.hashRow(row);
      if (this.persistedHash.get(k) !== h) {
        this.persistedHash.set(k, h);
        out.push({ tenantId: t.tenantId, table: t.table, id: t.id, data: row });
      }
    }
    this.touched.clear();
    return out;
  }

  /** Re-queues changes after a failed write so the next flush retries them. */
  requeueChanges(changes: Array<{ tenantId: string; table: string; id: string; deleted?: boolean }>): void {
    for (const c of changes) {
      const k = RlsTenantStore.changeKey(c.tenantId, c.table, c.id);
      this.persistedHash.delete(k);
      if (!this.changeLog.has(k)) this.changeLog.set(k, { tenantId: c.tenantId, table: c.table, id: c.id, deleted: !!c.deleted });
    }
  }

  /** Loads persisted rows for one tenant (boot-time hydration). */
  restoreTenantRows(tenantId: string, rows: Array<{ table: string; id: string; data: Record<string, any> }>): number {
    let n = 0;
    for (const r of rows) {
      const tableMap = this.tables.get(r.table as TenantRlsTableName);
      if (!tableMap) continue;
      const record = { ...r.data, id: r.id, tenant_id: tenantId, tenantId };
      tableMap.set(RlsTenantStore.key(tenantId, r.id), record);
      this.persistedHash.set(RlsTenantStore.changeKey(tenantId, r.table, r.id), RlsTenantStore.hashRow(record));
      n++;
    }
    return n;
  }

  static getCurrentTenantId(): string | null {
    const ctx = rlsContextStore.getStore();
    return ctx?.tenantId || null;
  }

  static getCurrentContext(): RlsRequestContext | null {
    return rlsContextStore.getStore() || null;
  }

  static runWithTenantContext<T>(
    context: Omit<RlsRequestContext, "requestId"> & { requestId?: string },
    fn: () => T
  ): T {
    if (!context.tenantId) {
      throw new Error("RLS Violation: tenantId is required to open a tenant transaction");
    }
    const fullContext: RlsRequestContext = {
      ...context,
      requestId: context.requestId || crypto.randomUUID(),
    };
    return rlsContextStore.run(fullContext, fn);
  }

  /**
   * Generates the exact PostgreSQL transaction prologue for PgBouncer transaction mode.
   */
  static buildSetLocalTenantSql(tenantId: string): { text: string; values: [string] } {
    if (!/^[0-9a-zA-Z_-]{2,64}$/.test(tenantId)) {
      throw new Error(`Invalid tenantId format for RLS SET LOCAL: ${tenantId}`);
    }
    return {
      text: "SELECT set_config('app.current_tenant', $1, true);",
      values: [tenantId],
    };
  }

  /**
   * Inserts a row. Mirrors `WITH CHECK (tenant_id = current_tenant)`.
   */
  insert<T extends Record<string, any>>(
    table: TenantRlsTableName,
    row: T
  ): T & { id: string; tenant_id: string } {
    const activeTenantId = RlsTenantStore.getCurrentTenantId();
    if (!activeTenantId) {
      throw new Error(
        `RLS WITH CHECK violation on table "${table}": app.current_tenant is not set`
      );
    }

    const rowTenantId = row.tenant_id || row.tenantId || activeTenantId;
    if (rowTenantId !== activeTenantId) {
      throw new Error(
        `RLS WITH CHECK violation on table "${table}": cannot insert row for tenant '${rowTenantId}' while active tenant is '${activeTenantId}'`
      );
    }

    const tableMap = this.tables.get(table);
    if (!tableMap) {
      throw new Error(`Unknown RLS table: ${table}`);
    }

    const id = String(row.id || crypto.randomUUID());
    const key = RlsTenantStore.key(activeTenantId, id);
    if (tableMap.has(key)) {
      throw new Error(`Duplicate key: row '${id}' already exists in "${table}"`);
    }
    const record = {
      ...row,
      id,
      tenant_id: activeTenantId,
      tenantId: activeTenantId,
      createdAt: row.createdAt || new Date(),
      updatedAt: new Date(),
    };

    tableMap.set(key, record);
    this.recordChange(activeTenantId, table, id, false);
    return record;
  }

  /**
   * Mirrors `USING (tenant_id = current_tenant)`: no tenant context -> zero rows.
   */
  findMany<T = Record<string, any>>(
    table: TenantRlsTableName,
    predicate?: (row: T) => boolean
  ): T[] {
    const activeTenantId = RlsTenantStore.getCurrentTenantId();
    if (!activeTenantId) {
      return []; // Fail-closed RLS behavior
    }

    const tableMap = this.tables.get(table);
    if (!tableMap) return [];

    const prefix = `${activeTenantId}\u0000`;
    const results: T[] = [];
    for (const [key, row] of tableMap) {
      if (!key.startsWith(prefix)) continue;
      if (!predicate || predicate(row as T)) {
        results.push(row as T);
        this.recordTouch(row, table);
      }
    }
    return results;
  }

  findById<T = Record<string, any>>(table: TenantRlsTableName, id: string): T | null {
    const activeTenantId = RlsTenantStore.getCurrentTenantId();
    if (!activeTenantId) return null;

    const row = this.tables.get(table)?.get(RlsTenantStore.key(activeTenantId, String(id)));
    if (!row) return null;
    this.recordTouch(row, table);
    return row as T;
  }

  updateById<T extends Record<string, any>>(
    table: TenantRlsTableName,
    id: string,
    patch: Partial<T>
  ): T | null {
    const activeTenantId = RlsTenantStore.getCurrentTenantId();
    if (!activeTenantId) return null;

    const tableMap = this.tables.get(table);
    const key = RlsTenantStore.key(activeTenantId, String(id));
    const existing = tableMap?.get(key);
    if (!existing) {
      return null; // Invisible under RLS USING policy
    }

    if (
      (patch.tenant_id && patch.tenant_id !== activeTenantId) ||
      (patch.tenantId && patch.tenantId !== activeTenantId)
    ) {
      throw new Error(
        `RLS WITH CHECK violation on table "${table}": cannot reassign tenant_id`
      );
    }

    const updated = {
      ...existing,
      ...patch,
      id: existing.id,
      tenant_id: activeTenantId,
      tenantId: activeTenantId,
      updatedAt: new Date(),
    };
    tableMap!.set(key, updated);
    this.recordChange(activeTenantId, table, existing.id, false);
    return updated as unknown as T;
  }

  deleteById(table: TenantRlsTableName, id: string): boolean {
    const activeTenantId = RlsTenantStore.getCurrentTenantId();
    if (!activeTenantId) return false;

    const tableMap = this.tables.get(table);
    const key = RlsTenantStore.key(activeTenantId, String(id));
    if (!tableMap?.has(key)) {
      return false;
    }
    tableMap.delete(key);
    this.recordChange(activeTenantId, table, String(id), true);
    return true;
  }

  /**
   * Platform Admin Purge (Requires explicit tenantId verification)
   */
  purgeTenantDataAsAdmin(tenantId: string): number {
    let totalPurged = 0;
    const prefix = `${tenantId}\u0000`;
    for (const [table, tableMap] of this.tables) {
      for (const [key, row] of Array.from(tableMap.entries())) {
        if (key.startsWith(prefix)) {
          tableMap.delete(key);
          this.recordChange(tenantId, table, row.id, true);
          totalPurged++;
        }
      }
    }
    return totalPurged;
  }
}
