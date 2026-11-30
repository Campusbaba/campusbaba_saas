import axios from "axios";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api/v1";

const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true, // P0-7 Fix: Send httpOnly Secure SameSite=Lax cookies automatically
  timeout: 30000,
});

// Attach Bearer fallback if present
api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("superadmin_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

// Global error handler
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      if (typeof window !== "undefined") {
        localStorage.removeItem("superadmin_token");
        window.location.href = "/";
      }
    }
    return Promise.reject(error);
  }
);

// ─── Auth ───────────────────────────────────────────
export async function loginSuperAdmin(email: string, password: string) {
  const res = await api.post("/superadmin/login", { email, password });
  return res.data;
}

export async function logoutSuperAdmin() {
  const res = await api.post("/superadmin/logout");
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

export async function impersonateOrganization(id: string, reason: string) {
  const res = await api.post(`/superadmin/tenants/${id}/impersonate`, {
    reason,
  });
  return res.data;
}

export async function deleteOrganization(id: string) {
  const res = await api.delete(`/superadmin/tenants/${id}`);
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

export default api;
