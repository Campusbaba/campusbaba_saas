import {
  AuditRecordWrite,
  PersistencePort,
  PersistenceSnapshot,
  PlatformRecordChange,
  TenantRowChange,
} from "../../../ports/PersistencePort";

/**
 * Non-durable driver for unit tests only. Production refuses to boot with it.
 * Keeps written data in a separate structure so tests can simulate restarts.
 */
export class MemoryPersistenceAdapter implements PersistencePort {
  readonly driverName = "memory";
  readonly tenantRows = new Map<string, Map<string, Record<string, unknown>>>();
  readonly platformRows = new Map<string, unknown>();
  readonly auditRows: AuditRecordWrite[] = [];

  async init() {}

  async loadPlatform(): Promise<PersistenceSnapshot> {
    return {
      platform: Array.from(this.platformRows.entries()).map(([key, data]) => {
        const [collection, id] = key.split("\u0000");
        return { collection, id, data: JSON.parse(JSON.stringify(data)) };
      }),
      audit: this.auditRows.map((a) => ({ id: a.id, data: a.data })),
    };
  }

  async loadTenantRows(tenantId: string) {
    const rows = this.tenantRows.get(tenantId) || new Map();
    return Array.from(rows.entries()).map(([key, data]) => {
      const [table, id] = key.split("\u0000");
      return { table, id, data: JSON.parse(JSON.stringify(data)) };
    });
  }

  async writeTenantChanges(changes: TenantRowChange[]) {
    for (const c of changes) {
      if (!this.tenantRows.has(c.tenantId)) this.tenantRows.set(c.tenantId, new Map());
      const key = `${c.table}\u0000${c.id}`;
      if (c.deleted) this.tenantRows.get(c.tenantId)!.delete(key);
      else this.tenantRows.get(c.tenantId)!.set(key, JSON.parse(JSON.stringify(c.data)));
    }
  }

  async writePlatformChanges(changes: PlatformRecordChange[]) {
    for (const c of changes) {
      const key = `${c.collection}\u0000${c.id}`;
      if (c.deleted) this.platformRows.delete(key);
      else this.platformRows.set(key, JSON.parse(JSON.stringify(c.data ?? null)));
    }
  }

  async appendAudit(records: AuditRecordWrite[]) {
    this.auditRows.push(...records);
  }

  async ping() {
    return true;
  }

  async close() {}
}
