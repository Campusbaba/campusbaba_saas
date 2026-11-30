import { Request, Response, NextFunction } from "express";
import { container } from "../composition/container";

/** Paths an organization with an expired subscription may still use (to log in and pay). */
const ALWAYS_ALLOWED = ["/auth", "/billing"];

/**
 * Subscription gate. Runs after `tenantResolver`.
 * Lazily expires trials / paid periods and answers 402 for expired organizations,
 * leaving login, billing and read-only governance reachable so admins can pay.
 */
export const subscriptionGate = (req: Request, res: Response, next: NextFunction) => {
  const tenant = req.tenant as any;
  if (!tenant) return next();

  const record = container.platformSaas.getTenant(tenant.subdomain);
  if (record) container.billing.evaluate(record);
  if (record?.subscriptionStatus !== "past_due") return next();

  const allowed =
    ALWAYS_ALLOWED.some((p) => req.path === p || req.path.startsWith(`${p}/`)) ||
    (req.method === "GET" && req.path.startsWith("/governance"));
  if (allowed) return next();

  return res.status(402).json({
    success: false,
    code: "SUBSCRIPTION_EXPIRED",
    message: "Your trial or subscription has expired. Please renew from Billing & Subscription.",
  });
};
