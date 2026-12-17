/**
 * Pure Domain: Platform (RMS) roles & permissions.
 * Replaces the single all-powerful "superadmin" with least-privilege staff roles.
 */

export const PLATFORM_PERMISSIONS = {
  DASHBOARD_READ: "platform:dashboard:read",
  TENANTS_READ: "platform:tenants:read",
  TENANTS_PROVISION: "platform:tenants:provision",
  TENANTS_UPDATE: "platform:tenants:update",
  TENANTS_LIFECYCLE: "platform:tenants:lifecycle", // suspend / activate / trial / export
  TENANTS_PURGE_REQUEST: "platform:tenants:purge:request",
  TENANTS_PURGE_APPROVE: "platform:tenants:purge:approve",
  TENANT_ADMINS_MANAGE: "platform:tenant_admins:manage",
  IMPERSONATE_READ: "platform:impersonate:read",
  IMPERSONATE_WRITE: "platform:impersonate:write",
  PLANS_MANAGE: "platform:plans:manage",
  BILLING_READ: "platform:billing:read",
  BILLING_SETTINGS: "platform:billing:settings",
  BILLING_APPROVE: "platform:billing:approve",
  NOTICES_MANAGE: "platform:notices:manage",
  AUDIT_READ: "platform:audit:read",
  GOVERNANCE_MANAGE: "platform:governance:manage",
  SUPPORT_MANAGE: "platform:support:manage",
  APPROVALS_DECIDE: "platform:approvals:decide",
  STAFF_MANAGE: "platform:staff:manage",
} as const;

export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[keyof typeof PLATFORM_PERMISSIONS];
export type PlatformRole = "owner" | "ops" | "finance" | "support" | "sales" | "readonly";
export const PLATFORM_ROLES: PlatformRole[] = ["owner", "ops", "finance", "support", "sales", "readonly"];

const P = PLATFORM_PERMISSIONS;

export const PLATFORM_ROLE_PERMISSIONS: Record<PlatformRole, PlatformPermission[]> = {
  owner: Object.values(P),
  ops: [
    P.DASHBOARD_READ,
    P.TENANTS_READ,
    P.TENANTS_PROVISION,
    P.TENANTS_UPDATE,
    P.TENANTS_LIFECYCLE,
    P.TENANTS_PURGE_REQUEST,
    P.TENANT_ADMINS_MANAGE,
    P.IMPERSONATE_READ,
    P.NOTICES_MANAGE,
    P.AUDIT_READ,
    P.SUPPORT_MANAGE,
    P.BILLING_READ,
  ],
  finance: [
    P.DASHBOARD_READ,
    P.TENANTS_READ,
    P.BILLING_READ,
    P.BILLING_SETTINGS,
    P.BILLING_APPROVE,
    P.PLANS_MANAGE,
    P.APPROVALS_DECIDE,
    P.AUDIT_READ,
  ],
  support: [P.DASHBOARD_READ, P.TENANTS_READ, P.IMPERSONATE_READ, P.SUPPORT_MANAGE, P.BILLING_READ],
  sales: [P.DASHBOARD_READ, P.TENANTS_READ, P.TENANTS_PROVISION, P.BILLING_READ],
  readonly: [P.DASHBOARD_READ, P.TENANTS_READ, P.BILLING_READ, P.AUDIT_READ],
};

export function platformRoleHas(role: string | undefined, permission: PlatformPermission): boolean {
  if (!role) return false;
  const perms = PLATFORM_ROLE_PERMISSIONS[role as PlatformRole];
  return !!perms && perms.includes(permission);
}
