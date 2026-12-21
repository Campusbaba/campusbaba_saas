import axios from "axios";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "https://campusbaba-saas.onrender.com/api/v1";

const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true, // P0-7 Fix: Send httpOnly Secure SameSite=Lax cookies automatically
  timeout: 30000,
});

// The session lives only in the API's httpOnly cookie (never in localStorage, so XSS cannot steal it).
// Mutating requests carry a custom header: browsers cannot send it cross-site without a CORS
// preflight, which the API only allows for the RMS origin (CSRF protection).
api.interceptors.request.use((config) => {
  config.headers["X-CampusBaba-CSRF"] = "1";
  return config;
});

// Global error handler
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const code = error.response?.data?.code;
    const url = String(error.config?.url || "");
    if (typeof window !== "undefined" && !url.includes("/superadmin/login")) {
      if (status === 401 && window.location.pathname !== "/") {
        window.location.href = "/";
      } else if (
        status === 403 &&
        (code === "PASSWORD_CHANGE_REQUIRED" || code === "MFA_ENROLLMENT_REQUIRED") &&
        !window.location.pathname.startsWith("/account/security")
      ) {
        window.location.href = "/account/security";
      }
    }
    return Promise.reject(error);
  }
);

// ─── Auth & own account ─────────────────────────────
export type PlatformRole = "owner" | "ops" | "finance" | "support" | "sales" | "readonly";

export interface PlatformSession {
  admin: { id: string; name: string; email: string; role: PlatformRole; mfaEnabled: boolean };
  permissions: string[];
  restricted: "password_change" | "mfa_enrollment" | null;
}

export async function loginSuperAdmin(email: string, password: string, otp?: string) {
  const res = await api.post("/superadmin/login", { email, password, ...(otp ? { otp } : {}) });
  return res.data as { success: boolean; data: PlatformSession };
}

export async function logoutSuperAdmin() {
  const res = await api.post("/superadmin/logout");
  return res.data;
}

export async function getMe() {
  const res = await api.get("/superadmin/me");
  return res.data as { success: boolean; data: PlatformSession & { mustChangePassword: boolean } };
}

export async function changeMyPassword(currentPassword: string, newPassword: string) {
  const res = await api.post("/superadmin/me/password", { currentPassword, newPassword });
  return res.data;
}

export async function beginMfaEnrollment() {
  const res = await api.post("/superadmin/mfa/enroll");
  return res.data as { success: boolean; data: { secret: string; otpauthUrl: string } };
}

export async function confirmMfaEnrollment(code: string) {
  const res = await api.post("/superadmin/mfa/verify", { code });
  return res.data;
}

export async function disableMfa(password: string, code: string) {
  const res = await api.post("/superadmin/mfa/disable", { password, code });
  return res.data;
}

// ─── Platform staff & four-eyes approvals ───────────
export async function listPlatformStaff() {
  const res = await api.get("/superadmin/staff");
  return res.data;
}

export async function createPlatformStaff(data: { name: string; email: string; role: PlatformRole; password: string }) {
  const res = await api.post("/superadmin/staff", data);
  return res.data;
}

export async function updatePlatformStaff(
  id: string,
  data: { name?: string; role?: PlatformRole; isActive?: boolean; resetPassword?: string; unlock?: boolean }
) {
  const res = await api.put(`/superadmin/staff/${id}`, data);
  return res.data;
}

export async function removePlatformStaff(id: string) {
  const res = await api.delete(`/superadmin/staff/${id}`);
  return res.data;
}

export async function listApprovals(status?: string) {
  const res = await api.get("/superadmin/approvals", { params: status ? { status } : undefined });
  return res.data;
}

export async function decideApproval(id: string, decision: "approve" | "reject", note?: string) {
  const res = await api.post(`/superadmin/approvals/${id}/decision`, { decision, note });
  return res.data;
}

// ─── Plans (Fixes P0-11) ────────────────────────────
export async function getPlans() {
  const res = await api.get("/superadmin/plans");
  return res.data;
}

export async function upsertPlan(data: {
  code: string;
  name: string;
  nameBn?: string;
  priceBdt: number;
  maxStudents?: number;
  maxTeachers?: number;
  maxAdmins?: number;
  storageLimitMb?: number;
}) {
  const res = await api.post("/superadmin/plans", data);
  return res.data;
}

// ─── Audit Logs ─────────────────────────────────────
export async function getAuditLogs(params?: {
  tenantId?: string;
  action?: string;
  limit?: number;
}) {
  const res = await api.get("/superadmin/audit-logs", { params });
  return res.data;
}

// ─── Centralized Governance, Security & RBAC Control Plane ──
export async function getPlatformGovernance() {
  const res = await api.get("/superadmin/governance");
  return res.data;
}

export async function updatePlatformSecurityPolicy(
  data: Record<string, unknown>
) {
  const res = await api.put("/superadmin/governance/policy", data);
  return res.data;
}

export async function updateGlobalRolePermissions(data: {
  roleCode: string;
  permissions: string[];
  propagateToAllTenants?: boolean;
}) {
  const res = await api.put("/superadmin/governance/rbac", data);
  return res.data;
}

export async function getTenantGovernance(tenantKey: string) {
  const res = await api.get(`/superadmin/governance/tenants/${tenantKey}`);
  return res.data;
}

export async function updateTenantGovernance(
  tenantKey: string,
  data: Record<string, unknown>
) {
  const res = await api.put(
    `/superadmin/governance/tenants/${tenantKey}`,
    data
  );
  return res.data;
}

// ─── Dashboard Stats ────────────────────────────────
export async function getDashboardStats() {
  const res = await api.get("/superadmin/dashboard-stats");
  return res.data;
}

// ─── Tenants / Organizations ────────────────────────
export async function getOrganizations() {
  const res = await api.get("/superadmin/tenants");
  return res.data;
}

export async function getOrganizationDetails(id: string) {
  const res = await api.get(`/superadmin/tenants/${id}/details`);
  return res.data;
}

export async function provisionTenant(data: {
  name: string;
  subdomain: string;
  superAdminEmail?: string;
  superAdminPassword?: string;
  superAdminName?: string;
  adminEmail?: string;
  adminPassword?: string;
  maxStudents?: number;
  maxGuardians?: number;
  maxTeachers?: number;
  maxClasses?: number;
  maxAdmins?: number;
  billingPlan?: string;
  perStudentFeeBdt?: number;
  orgStudentShareBdt?: number;
  platformStudentShareBdt?: number;
  guardianPortalFree?: boolean;
  guardianMultiStudentAllowed?: boolean;
}) {
  const res = await api.post("/superadmin/tenants", data);
  return res.data;
}

export async function createOrganizationAdmin(
  tenantId: string,
  data: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    role?: "superadmin" | "admin";
    phone?: string;
    position?: string;
  }
) {
  const res = await api.post(`/superadmin/tenants/${tenantId}/admins`, data);
  return res.data;
}

export async function updateOrganizationAdmin(
  tenantId: string,
  userId: string,
  data: {
    email?: string;
    password?: string;
    firstName?: string;
    lastName?: string;
    position?: string;
    role?: "superadmin" | "admin";
    isActive?: boolean;
  }
) {
  const res = await api.put(
    `/superadmin/tenants/${tenantId}/admins/${userId}`,
    data
  );
  return res.data;
}

export async function deleteOrganizationAdmin(tenantId: string, userId: string) {
  const res = await api.delete(`/superadmin/tenants/${tenantId}/admins/${userId}`);
  return res.data;
}

export async function updateOrganization(
  id: string,
  data: {
    subscriptionStatus?: string;
    maxStudents?: number;
    maxTeachers?: number;
    maxAdmins?: number;
    billingPlan?: string;
  }
) {
  const res = await api.put(`/superadmin/tenants/${id}`, data);
  return res.data;
}

export async function suspendOrganization(id: string) {
  const res = await api.post(`/superadmin/tenants/${id}/suspend`);
  return res.data;
}

export async function activateOrganization(id: string) {
  const res = await api.post(`/superadmin/tenants/${id}/activate`);
  return res.data;
}

export async function exportOrganization(id: string) {
  const res = await api.post(`/superadmin/tenants/${id}/export`);
  return res.data;
}

export async function impersonateOrganization(id: string, reason: string, mode: "read" | "write" = "read") {
  const res = await api.post(`/superadmin/tenants/${id}/impersonate`, {
    reason,
    mode,
  });
  return res.data;
}

/** Requests a purge; it runs only after a second platform admin approves it (four-eyes). */
export async function deleteOrganization(id: string, reason?: string, force = false) {
  const res = await api.delete(`/superadmin/tenants/${id}`, {
    params: force ? { force: "true" } : undefined,
    data: { reason },
  });
  return res.data;
}

// ─── Global Notices ─────────────────────────────────
export async function getGlobalNotices() {
  const res = await api.get("/superadmin/notices");
  return res.data;
}

export async function createGlobalNotice(data: {
  title: string;
  content: string;
  category: string;
  targetAudience: string[];
  targetOrganizations: string[];
  priority: string;
  status: string;
  publishDate?: string;
  expiryDate?: string;
}) {
  const res = await api.post("/superadmin/notices", data);
  return res.data;
}

export async function updateGlobalNotice(
  id: string,
  data: Record<string, unknown>
) {
  const res = await api.put(`/superadmin/notices/${id}`, data);
  return res.data;
}

export async function deleteGlobalNotice(id: string) {
  const res = await api.delete(`/superadmin/notices/${id}`);
  return res.data;
}

// ─── SaaS Billing, bKash/QR/Bank Settings, Payment Approvals & Trial Control ───
export async function getBillingSettings() {
  const res = await api.get("/superadmin/billing/settings");
  return res.data;
}

export async function updateBillingSettings(data: {
  wallets?: Array<{
    id?: string;
    provider: "bkash" | "nagad" | "rocket";
    number: string;
    accountType: "personal" | "merchant" | "agent";
    label?: string;
    qrImageDataUrl?: string;
    isActive?: boolean;
  }>;
  banks?: Array<{
    id?: string;
    bankName: string;
    accountName: string;
    accountNumber: string;
    branch?: string;
    routingNumber?: string;
    isActive?: boolean;
  }>;
  instructions?: string;
  trialDays?: number;
  supportPhone?: string;
  supportEmail?: string;
}) {
  const res = await api.put("/superadmin/billing/settings", data);
  return res.data;
}

export async function getBillingPayments(
  status?: "pending" | "approved" | "rejected"
) {
  const res = await api.get("/superadmin/billing/payments", {
    params: status ? { status } : undefined,
  });
  return res.data;
}

export async function approveBillingPayment(id: string, note?: string) {
  const res = await api.post(`/superadmin/billing/payments/${id}/approve`, {
    note,
  });
  return res.data;
}

export async function rejectBillingPayment(id: string, note?: string) {
  const res = await api.post(`/superadmin/billing/payments/${id}/reject`, {
    note,
  });
  return res.data;
}

export async function controlOrganizationTrial(
  id: string,
  action: "extend" | "expire" | "restart" | "activate",
  days?: number
) {
  const res = await api.post(`/superadmin/tenants/${id}/trial`, {
    action,
    days,
  });
  return res.data;
}

// ─── SaaS operations (revenue, health, dunning, support, SMS credits) ─────────

export interface RevenueLedger {
  collected: number;
  pendingVerification: number;
  outstanding: number;
  mrr: number;
  arr: number;
  projectedNext3Months: number;
  tenants: { total: number; active: number; trialing: number; pastDue: number; suspended: number };
  byMonth: { month: string; collected: number; pending: number; rejected: number }[];
}

export interface TenantHealth {
  tenant: string;
  name: string;
  status: string;
  plan: string;
  score: number;
  band: "healthy" | "watch" | "at_risk";
  reasons: string[];
  onboarding: number;
  lastActivityAt: string | null;
  usage: { students: number; attendance7d: number; receipts30d: number; openTickets: number; smsCredits: number };
}

export interface DunningRow {
  tenant: string;
  name: string;
  status: string;
  plan: string;
  endsAt: string | null;
  daysLeft: number | null;
  amountDue: number;
  lastDunningAt: string | null;
  dunningCount: number;
}

export interface SupportTicketSummary {
  id: string;
  tenant: string;
  tenantName: string;
  ticketNo: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  messageCount: number;
  createdAt: string;
  updatedAt?: string;
}

export async function getRevenue(from?: string): Promise<{ data: RevenueLedger }> {
  const res = await api.get("/superadmin/revenue", { params: from ? { from } : undefined });
  return res.data;
}

export async function getTenantHealth(): Promise<{ data: TenantHealth[]; summary: { healthy: number; watch: number; atRisk: number } }> {
  const res = await api.get("/superadmin/health");
  return res.data;
}

export async function getTenantOnboarding(id: string) {
  const res = await api.get(`/superadmin/tenants/${id}/onboarding`);
  return res.data as { data: { percent: number; steps: { key: string; label: string; done: boolean }[] } };
}

export async function getDunning(withinDays = 7): Promise<{ data: DunningRow[] }> {
  const res = await api.get("/superadmin/dunning", { params: { withinDays } });
  return res.data;
}

export async function sendDunningReminder(id: string) {
  const res = await api.post(`/superadmin/tenants/${id}/dunning`);
  return res.data;
}

export interface DemoWorkspace {
  slug: string;
  name: string | null;
  exists: boolean;
  lastResetAt: string | null;
  autoResetHours: number;
}

export async function getDemoWorkspaces(): Promise<{ data: DemoWorkspace[] }> {
  const res = await api.get("/superadmin/demo-workspaces");
  return res.data;
}

export async function resetDemoWorkspace(slug: string) {
  const res = await api.post(`/superadmin/demo-workspaces/${encodeURIComponent(slug)}/reset`);
  return res.data as { message: string; data: { students: number; invoices: number; receipts: number; durationMs: number } };
}

export async function adjustSmsCredits(id: string, delta: number, reason: string) {
  const res = await api.post(`/superadmin/tenants/${id}/sms-credits`, { delta, reason });
  return res.data as { data: { balance: number } };
}

export async function listSupportTickets(status?: string): Promise<{ data: SupportTicketSummary[] }> {
  const res = await api.get("/superadmin/support/tickets", { params: status ? { status } : undefined });
  return res.data;
}

export async function getSupportTicket(tenant: string, id: string) {
  const res = await api.get(`/superadmin/support/tickets/${tenant}/${id}`);
  return res.data;
}

export async function replySupportTicket(tenant: string, id: string, message: string, opts: { internal?: boolean; status?: string } = {}) {
  const res = await api.post(`/superadmin/support/tickets/${tenant}/${id}/reply`, { message, ...opts });
  return res.data;
}

export default api;
