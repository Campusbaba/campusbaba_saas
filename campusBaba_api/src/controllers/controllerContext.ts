import { Request } from "express";
import { container } from "../composition/container";
import { PermissionCode } from "../domain/rbac/Permissions";

/** Tenant key (subdomain slug) of the current request. */
export const tenantOf = (req: Request): string =>
  req.tenant?.subdomain || req.resolvedTenantSlug || (req.user as any)?.tenantId || "";

/** Whether the caller's role holds `perm` under the tenant's current role matrix. */
export const hasPermission = (req: Request, perm: PermissionCode): boolean =>
  !!req.user && container.governance.hasPermission(tenantOf(req), req.user.role, perm);

/** Id of a possibly-populated reference. */
export const refId = (v: any): string => (v && typeof v === "object" ? String(v._id || v.id) : String(v ?? ""));

/** Records a semantic audit event for a tenant mutation. */
export async function auditTenant(
  req: Request,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  await container.audit.record({
    tenantId: tenantOf(req),
    actorUserId: req.user?.id,
    action,
    entityType,
    entityId,
    metadata: { ...metadata, actorRole: req.user?.role, ip: req.ip },
  });
}
