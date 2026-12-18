import { Router } from "express";
import {
  loginSuperAdmin,
  logoutSuperAdmin,
  provisionTenant,
  getTenants,
  updateTenant,
  getTenantDetails,
  getDashboardStats,
  suspendTenant,
  activateTenant,
  exportTenant,
  deleteTenant,
  impersonateTenant,
  getPlans,
  upsertPlan,
  getAuditLogs,
  createGlobalNotice,
  getGlobalNotices,
  updateGlobalNotice,
  deleteGlobalNotice,
  createTenantAdminFromRms,
  updateTenantAdminFromRms,
  deleteTenantAdminFromRms,
} from "../controllers/superAdminController";
import {
  getPaymentSettings,
  updatePaymentSettings,
  listPayments,
  approvePayment,
  rejectPayment,
  controlTrial,
} from "../controllers/billingController";
import {
  getPlatformGovernanceOverview,
  updatePlatformSecurityPolicy,
  updateGlobalRolePermissions,
  getSuperAdminTenantGovernance,
  updateSuperAdminTenantGovernance,
} from "../controllers/governanceController";
import {
  getMe,
  changeMyPassword,
  beginMfa,
  verifyMfa,
  disableMfa,
  listStaff,
  createStaff,
  updateStaff,
  removeStaff,
  listApprovals,
  decideApproval,
} from "../controllers/platformAccountController";
import {
  getRevenue,
  getTenantHealth,
  getTenantOnboarding,
  getDunning,
  sendDunningReminder,
  adjustTenantSmsCredits,
  listSupportTickets,
  getSupportTicket,
  replySupportTicket,
  listDemoWorkspaces,
  resetDemoWorkspace,
} from "../controllers/platformOpsController";
import { requireSuperAdmin, requirePlatformPermission as can, rateLimit } from "../middlewares/authMiddleware";
import { PLATFORM_PERMISSIONS as P } from "../domain/rbac/PlatformPermissions";

const router = Router();

// Public SuperAdmin Login (Rate-limited against brute-force)
router.post(
  "/login",
  rateLimit({ windowSeconds: 60, maxRequests: 10, keyPrefix: "sa_login" }),
  loginSuperAdmin
);

// Public read-only plans endpoint for RMS & marketing pricing display
router.get("/plans", getPlans);

// P0-1 Fix: All subsequent SuperAdmin routes require verified SuperAdmin JWT + Audit Logging
router.use(
  rateLimit({ windowSeconds: 60, maxRequests: 120, keyPrefix: "sa_api" }),
  requireSuperAdmin
);

// Every route below declares the platform permission it needs (least privilege per staff role).
router.post("/logout", logoutSuperAdmin);

// Own account: profile, password, MFA (also reachable from restricted sessions)
router.get("/me", getMe);
router.post("/me/password", rateLimit({ windowSeconds: 300, maxRequests: 10, keyPrefix: "sa_pw" }), changeMyPassword);
router.post("/mfa/enroll", beginMfa);
router.post("/mfa/verify", rateLimit({ windowSeconds: 300, maxRequests: 10, keyPrefix: "sa_mfa" }), verifyMfa);
router.post("/mfa/disable", rateLimit({ windowSeconds: 300, maxRequests: 5, keyPrefix: "sa_mfa_off" }), disableMfa);

// Platform staff & roles
router.get("/staff", can(P.STAFF_MANAGE), listStaff);
router.post("/staff", can(P.STAFF_MANAGE), createStaff);
router.put("/staff/:id", can(P.STAFF_MANAGE), updateStaff);
router.delete("/staff/:id", can(P.STAFF_MANAGE), removeStaff);

// Four-eyes approvals (tenant purge, …)
router.get("/approvals", can(P.TENANTS_READ), listApprovals);
router.post("/approvals/:id/decision", can(P.TENANTS_PURGE_APPROVE), decideApproval);

// Dashboard & Audit Logs
router.get("/dashboard-stats", can(P.DASHBOARD_READ), getDashboardStats);
router.get("/audit-logs", can(P.AUDIT_READ), getAuditLogs);

// Billing: bKash/Nagad/Rocket numbers + QR, bank accounts, trial length, payment verification
router.get("/billing/settings", can(P.BILLING_READ), getPaymentSettings);
router.put("/billing/settings", can(P.BILLING_SETTINGS), updatePaymentSettings);
router.get("/billing/payments", can(P.BILLING_READ), listPayments);
router.post("/billing/payments/:id/approve", can(P.BILLING_APPROVE), approvePayment);
router.post("/billing/payments/:id/reject", can(P.BILLING_APPROVE), rejectPayment);

// Plans Management
router.post("/plans", can(P.PLANS_MANAGE), upsertPlan);

// Centralized Security, RBAC & Feature Flag Control Plane
router.get("/governance", can(P.TENANTS_READ), getPlatformGovernanceOverview);
router.put("/governance/policy", can(P.GOVERNANCE_MANAGE), updatePlatformSecurityPolicy);
router.put("/governance/rbac", can(P.GOVERNANCE_MANAGE), updateGlobalRolePermissions);
router.get("/governance/tenants/:tenantKey", can(P.TENANTS_READ), getSuperAdminTenantGovernance);
router.put("/governance/tenants/:tenantKey", can(P.TENANTS_UPDATE), updateSuperAdminTenantGovernance);

// Tenants lifecycle: suspend -> export -> purge (purge needs a second approver)
router.get("/tenants", can(P.TENANTS_READ), getTenants);
router.post("/tenants", can(P.TENANTS_PROVISION), provisionTenant);
router.get("/tenants/:id/details", can(P.TENANTS_READ), getTenantDetails);
router.put("/tenants/:id", can(P.TENANTS_UPDATE), updateTenant);
router.post("/tenants/:id/trial", can(P.TENANTS_LIFECYCLE), controlTrial);
router.post("/tenants/:id/suspend", can(P.TENANTS_LIFECYCLE), suspendTenant);
router.post("/tenants/:id/activate", can(P.TENANTS_LIFECYCLE), activateTenant);
router.post("/tenants/:id/export", can(P.TENANTS_LIFECYCLE), exportTenant);
router.post("/tenants/:id/impersonate", can(P.IMPERSONATE_READ), impersonateTenant);
router.delete("/tenants/:id", can(P.TENANTS_PURGE_REQUEST), deleteTenant);

// Organization SuperAdmin & Admin Management
router.post("/tenants/:id/admins", can(P.TENANT_ADMINS_MANAGE), createTenantAdminFromRms);
router.put("/tenants/:id/admins/:userId", can(P.TENANT_ADMINS_MANAGE), updateTenantAdminFromRms);
router.delete("/tenants/:id/admins/:userId", can(P.TENANT_ADMINS_MANAGE), deleteTenantAdminFromRms);

// SaaS operations: revenue, tenant health, onboarding, dunning, SMS credits, support inbox
router.get("/revenue", can(P.BILLING_READ), getRevenue);
router.get("/health", can(P.TENANTS_READ), getTenantHealth);
router.get("/tenants/:id/onboarding", can(P.TENANTS_READ), getTenantOnboarding);
router.get("/dunning", can(P.BILLING_READ), getDunning);
router.post("/tenants/:id/dunning", can(P.BILLING_APPROVE), sendDunningReminder);
router.post("/tenants/:id/sms-credits", can(P.BILLING_APPROVE), adjustTenantSmsCredits);
router.get("/support/tickets", can(P.SUPPORT_MANAGE), listSupportTickets);
router.get("/support/tickets/:tenant/:ticketId", can(P.SUPPORT_MANAGE), getSupportTicket);
router.post("/support/tickets/:tenant/:ticketId/reply", can(P.SUPPORT_MANAGE), replySupportTicket);

// Global Notices
router.get("/notices", can(P.DASHBOARD_READ), getGlobalNotices);
router.post("/notices", can(P.NOTICES_MANAGE), createGlobalNotice);
router.put("/notices/:id", can(P.NOTICES_MANAGE), updateGlobalNotice);
router.delete("/notices/:id", can(P.NOTICES_MANAGE), deleteGlobalNotice);

// Demo workspaces
router.get("/demo-workspaces", can(P.TENANTS_READ), listDemoWorkspaces);
router.post("/demo-workspaces/:slug/reset", can(P.TENANTS_LIFECYCLE), rateLimit({ windowSeconds: 600, maxRequests: 5, keyPrefix: "sa_demo_reset" }), resetDemoWorkspace);

export default router;
