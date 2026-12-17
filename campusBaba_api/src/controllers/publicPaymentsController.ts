import { Request, Response } from "express";
import { container } from "../composition/container";
import { RlsTenantStore } from "../infrastructure/persistence/postgres/rlsTransaction";
import { confirmOnlinePayment, resultUrl, ONLINE_GATEWAYS, OnlineGateway, ConfirmOutcome } from "../application/modules/onlinePayments";

/**
 * Gateway return and IPN endpoints for online fee payment.
 *   GET|POST /public/payments/:gateway/callback?tenant=&ref=  → browser comes back from the gateway; redirects to the app
 *   POST     /public/payments/:gateway/ipn?tenant=&ref=       → server-to-server notification; JSON
 * Both are public (the gateway cannot hold a session). They trust nothing in the request: the
 * gateway is asked to verify the transaction, and the result must match the pending checkout row.
 */
const REF_RE = /^[A-Za-z0-9_-]{6,64}$/;

async function confirm(req: Request): Promise<ConfirmOutcome | null> {
  const gateway = String(req.params.gateway || "") as OnlineGateway;
  const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, unknown>;
  // The SSLCommerz IPN URL is fixed per store, so it carries no query string: fall back to the
  // tenant SSLCommerz echoes back (value_b) and find our row by its tran_id. Both are only hints;
  // the gateway's validated record must still name this tenant, invoice and amount.
  const tenantId = String(req.query.tenant || body.value_b || "").toLowerCase().trim();
  let ref = String(req.query.ref || "").trim();
  if (!(ONLINE_GATEWAYS as readonly string[]).includes(gateway) || !tenantId || tenantId.length > 63) return null;
  const rec = container.platformSaas.getTenant(tenantId);
  if (!rec || ["purged", "exported"].includes(rec.subscriptionStatus)) return null;
  if (!ref && body.tran_id) {
    const tranId = String(body.tran_id).slice(0, 120);
    ref = RlsTenantStore.runWithTenantContext({ tenantId: rec.subdomain }, () =>
      container.rlsStore.findMany<any>("online_payments", (p) => p.gateway === gateway && p.sessionId === tranId)[0]?.id || ""
    );
  }
  if (!REF_RE.test(ref)) return null;
  // Query string first, then the posted body (bKash returns by GET, SSLCommerz posts a form).
  // tenant and ref are ours and are never taken from the body.
  const { tenant: _t, ref: _r, ...query } = req.query as Record<string, unknown>;
  const payload = { ...query, ...body } as Record<string, unknown>;
  const signature = req.get("x-gateway-signature") || undefined;
  return RlsTenantStore.runWithTenantContext({ tenantId: rec.subdomain }, () =>
    confirmOnlinePayment(rec.subdomain, gateway, ref, payload, signature)
  );
}

export const paymentCallback = async (req: Request, res: Response) => {
  let outcome: ConfirmOutcome | null = null;
  try {
    outcome = await confirm(req);
  } catch (e) {
    console.error("Payment callback error:", (e as Error).message);
  }
  const ref = String(req.query.ref || "").slice(0, 64);
  res.redirect(303, resultUrl(outcome?.status || "failed", ref, outcome?.invoiceId));
};

export const paymentIpn = async (req: Request, res: Response) => {
  try {
    const outcome = await confirm(req);
    if (!outcome) return res.status(404).json({ success: false, message: "Unknown payment session" });
    res.json({ success: outcome.status === "paid" || outcome.status === "already_paid", status: outcome.status });
  } catch (e) {
    console.error("Payment IPN error:", (e as Error).message);
    res.status(500).json({ success: false, message: "IPN processing failed" });
  }
};
