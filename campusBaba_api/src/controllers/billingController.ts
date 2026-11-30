import { Request, Response } from "express";
import { container } from "../composition/container";
import { BillingError } from "../application/services/BillingService";
import { asyncHandler } from "../middlewares/asyncHandler";

type Handler = (req: Request, res: Response) => Promise<unknown>;

/** Maps domain BillingError → HTTP response; everything else bubbles to errorHandler. */
const billing = (fn: Handler) =>
  asyncHandler(async (req: Request, res: Response) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof BillingError) {
        return res.status(err.status).json({ success: false, message: err.message });
      }
      throw err;
    }
  });

const requireOrgOwner = (req: Request) => {
  const role = req.user?.role;
  if (role !== "superadmin" && role !== "admin")
    throw new BillingError("Only organization admins can manage billing", 403);
  return req.user!;
};

const ok = (res: Response, data: unknown, status = 200) =>
  res.status(status).json({ success: true, data });

// ─── Tenant side (/billing) ─────────────────────────────────────────────────

export const getOverview = billing(async (req, res) => {
  requireOrgOwner(req);
  ok(res, container.billing.getOverview(req.tenant!.subdomain));
});

export const submitPayment = billing(async (req, res) => {
  const user = requireOrgOwner(req);
  const submission = await container.billing.submitPayment(
    req.tenant!.subdomain,
    req.body || {},
    user.id
  );
  ok(res, submission, 201);
});

// ─── Platform side (/superadmin/billing) ────────────────────────────────────

export const getPaymentSettings = billing(async (_req, res) => {
  ok(res, container.billing.getSettings());
});

export const updatePaymentSettings = billing(async (req, res) => {
  ok(res, await container.billing.updateSettings(req.body || {}, req.superAdmin!.id));
});

export const listPayments = billing(async (req, res) => {
  const status = req.query.status as "pending" | "approved" | "rejected" | undefined;
  ok(res, container.billing.listSubmissions({ status }));
});

export const approvePayment = billing(async (req, res) => {
  ok(res, await container.billing.approve(req.params.id, req.superAdmin!.id, req.body?.note));
});

export const rejectPayment = billing(async (req, res) => {
  ok(res, await container.billing.reject(req.params.id, req.superAdmin!.id, req.body?.note));
});

export const controlTrial = billing(async (req, res) => {
  const { action, days } = req.body || {};
  const rec = await container.billing.controlTrial(
    req.params.id,
    action,
    days,
    req.superAdmin!.id
  );
  ok(res, rec);
});
