import { container } from "../../composition/container";
import { AppError } from "../../middlewares/errorHandler";
import { TenantRlsTableName } from "../../infrastructure/persistence/postgres/schema";
import { nextSequence } from "../../models";

/**
 * Tenant data access for application modules. Every call runs against the RLS tenant store, so it
 * only ever sees the tenant whose context is active (set per request by tenantResolver, or per
 * tenant by the scheduler). Transport-free: no Express types here.
 */
export const db = {
  all<T = any>(table: TenantRlsTableName, pred?: (r: T) => boolean): T[] {
    return container.rlsStore.findMany<T>(table, pred);
  },
  get<T = any>(table: TenantRlsTableName, id: string): T | null {
    return container.rlsStore.findById<T>(table, String(id));
  },
  must<T = any>(table: TenantRlsTableName, id: string, label = "Record"): T {
    const r = container.rlsStore.findById<T>(table, String(id));
    if (!r) throw new AppError(404, `${label} not found`);
    return r;
  },
  insert<T extends Record<string, any>>(table: TenantRlsTableName, row: T): T & { id: string } {
    return container.rlsStore.insert(table, row);
  },
  update<T extends Record<string, any>>(table: TenantRlsTableName, id: string, patch: Partial<T>): T {
    const r = container.rlsStore.updateById<T>(table, String(id), patch);
    if (!r) throw new AppError(404, "Record not found");
    return r;
  },
  remove(table: TenantRlsTableName, id: string): boolean {
    return container.rlsStore.deleteById(table, String(id));
  },
};

/** Tenant-scoped human-readable serial (e.g. RCPT-2026-000123). */
export async function serial(name: string, prefix: string, pad = 6): Promise<string> {
  const n = await nextSequence(name);
  return `${prefix}${String(n).padStart(pad, "0")}`;
}
