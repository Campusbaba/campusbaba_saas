import axios from "axios";
import { getSession } from "next-auth/react";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api/v1",
  headers: { "Content-Type": "application/json" },
  withCredentials: true,
  timeout: 10000,
});

// Request interceptor – attach token from NextAuth session
api.interceptors.request.use(
  async (config) => {
    if (typeof window !== "undefined") {
      const session = await getSession();
      let tokenTenantId = "";
      if (session?.user?.accessToken) {
        config.headers.Authorization = `Bearer ${session.user.accessToken}`;
        try {
          const payloadPart = session.user.accessToken.split(".")[1];
          if (payloadPart) {
            const decoded = JSON.parse(atob(payloadPart));
            if (decoded?.tenantId) {
              tokenTenantId = String(decoded.tenantId).trim().toLowerCase();
            }
          }
        } catch {
          // ignore decode error
        }
      }

      // Attach Tenant ID for SaaS Architecture (always prefer token's bound tenantId to prevent cross-tenant 403)
      let tenantId =
        tokenTenantId ||
        ((session?.user as any)?.tenantId as string | undefined) ||
        localStorage.getItem("campusbaba_tenant_id")?.trim().toLowerCase() ||
        "";
      if (!tenantId) {
        const hostParts = window.location.hostname.split(".");
        if (hostParts.length >= 3 && hostParts[0] !== "www") {
          tenantId = hostParts[0];
        }
      }
      if (!tenantId) {
        tenantId = process.env.NEXT_PUBLIC_TENANT_ID || "demo";
      }

      if (tenantId) {
        config.headers["x-tenant-id"] = tenantId;
        if (tokenTenantId) {
          localStorage.setItem("campusbaba_tenant_id", tokenTenantId);
        }
      }
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// Response interceptor – normalize errors & detect 402 SUBSCRIPTION_EXPIRED
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      typeof window !== "undefined" &&
      error.response?.status === 402 &&
      !window.location.pathname.startsWith("/admin/billing")
    ) {
      window.dispatchEvent(new CustomEvent("campusbaba:subscription-expired"));
    }
    const message =
      error.response?.data?.message || error.message || "Something went wrong";
    return Promise.reject(new Error(message));
  },
);

export default api;
