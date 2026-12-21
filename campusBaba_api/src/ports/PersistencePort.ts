/**
 * PersistencePort — durable storage for tenant rows and platform state.
 *
 * Tenant rows are written inside a transaction that switches to the
 * non-privileged RLS role and sets `app.current_tenant`, so PostgreSQL
 * Row-Level Security (FORCE RLS) is the final isolation guarantee.
 */

export interface TenantRowChange {
  tenantId: string;
  table: string;
  id: string;
  /** Row payload for an upsert; omitted for a delete. */
  data?: Record<string, unknown>;
  deleted?: boolean;
}

export interface PlatformRecordChange {
  collection: string;
  id: string;
  data?: unknown;
  deleted?: boolean;
}

export interface AuditRecordWrite {
  id: string;
  tenantId: string | null;
  data: Record<string, unknown>;
  createdAt: Date;
}

export interface PersistenceSnapshot {
  platform: Array<{ collection: string; id: string; data: unknown }>;
  audit: Array<{ id: string; data: Record<string, unknown> }>;
}

export interface PersistencePort {
  readonly driverName: string;
  /** Applies runtime migrations; throws if the database is unreachable. */
  init(): Promise<void>;
  loadPlatform(): Promise<PersistenceSnapshot>;
  /** Loads one tenant's rows under that tenant's RLS context. */
  loadTenantRows(
    tenantId: string
  ): Promise<Array<{ table: string; id: string; data: Record<string, unknown> }>>;
  writeTenantChanges(changes: TenantRowChange[]): Promise<void>;
  writePlatformChanges(changes: PlatformRecordChange[]): Promise<void>;
  appendAudit(records: AuditRecordWrite[]): Promise<void>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

/**
 * A piece of in-process state that must survive restarts.
 * `snapshot()` returns the current entries; the durability coordinator
 * diffs them against what was last written and persists only changes.
 */
export interface DurableCollection {
  readonly name: string;
  snapshot(): Array<[string, unknown]>;
  restore(entries: Array<[string, unknown]>): void;
}
