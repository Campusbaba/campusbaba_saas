import crypto from "crypto";
import { container } from "../../composition/container";
import { AppError } from "../../middlewares/errorHandler";
import { round2 } from "../../domain/fees/FeeEngine";
import { db } from "./store";
import { collect, recompute } from "./fees";
import { studentName } from "./notifications";

/**
 * Online fee payment for guardians and students.
 *
 * Flow:
 *   1. startCheckout() makes a checkout at the gateway for an open invoice and stores a pending
 *      `online_payments` row. Its callback URL carries the tenant and that row's id.
 *   2. The gateway sends the payer back to the public callback, or posts an IPN. confirmOnlinePayment()
 *      asks the gateway to verify the transaction: bKash execute/query, SSLCommerz validation API,
 *      or an HMAC signature for the simulated gateway. Nothing the browser posts is trusted as is.
 *   3. If verification passes and the invoice, session and amount match the pending row, the payment
 *      goes through fees.collect(), so it gets a receipt, an allocation and the receipt SMS. The
 *      transaction id is the receipt reference, so a callback that arrives twice cannot post twice.
 */
export const ONLINE_GATEWAYS = ["bkash", "sslcommerz", "nagad", "aamarpay"] as const;
export type OnlineGateway = (typeof ONLINE_GATEWAYS)[number];

const RECEIPT_METHOD: Record<OnlineGateway, "bkash" | "sslcommerz" | "nagad" | "card"> = {
  bkash: "bkash",
  sslcommerz: "sslcommerz",
  nagad: "nagad",
  aamarpay: "card",
};

export function callbackUrl(gateway: OnlineGateway, tenantId: string, ref: string) {
  const q = new URLSearchParams({ tenant: tenantId, ref }).toString();
  return `${container.config.publicUrls.api}/api/v1/public/payments/${gateway}/callback?${q}`;
}

export function resultUrl(status: string, ref: string, invoiceId?: string) {
  const q = new URLSearchParams({ status, ref, ...(invoiceId ? { invoice: invoiceId } : {}) }).toString();
  return `${container.config.publicUrls.app}/payment-result?${q}`;
}

export async function startCheckout(
  tenantId: string,
  invoiceId: string,
  input: { gateway: OnlineGateway; amount?: number },
  actor: { id?: string; phone?: string; email?: string }
) {
  const gov: any = container.governance.getTenantGovernance(tenantId);
  if (gov?.featureFlags?.onlinePayments === false) throw new AppError(403, "Online payment is turned off for this institution");

  const inv = db.must<any>("fee_invoices", invoiceId, "Invoice");
  if (inv.status === "void") throw new AppError(409, "Invoice is void");
  const { balance } = recompute(inv);
  if (balance <= 0) throw new AppError(409, "This invoice is already paid");
  const amount = round2(input.amount ?? balance);
  if (amount <= 0 || amount > balance) throw new AppError(400, `Amount must be between ৳1 and the outstanding balance (৳${balance})`);

  let gateway;
  try {
    gateway = container.providerResolver.resolvePaymentGateway(input.gateway, tenantId);
  } catch {
    throw new AppError(400, `Online payment by ${input.gateway} is not set up for this institution`);
  }

  // Reuse a recent pending checkout for the same invoice, gateway and amount instead of stacking sessions.
  const now = Date.now();
  const open = db.all<any>(
    "online_payments",
    (p) => p.invoiceId === invoiceId && p.gateway === input.gateway && p.status === "pending" && Number(p.amount) === amount && new Date(p.expiresAt).getTime() > now
  )[0];
  if (open?.redirectUrl) return open;

  const row = db.insert("online_payments", {
    invoiceId,
    studentId: inv.studentId,
    gateway: input.gateway,
    amount,
    status: "pending",
    sessionId: null as string | null,
    redirectUrl: null as string | null,
    transactionId: null as string | null,
    receiptId: null as string | null,
    initiatedBy: actor.id || null,
    expiresAt: new Date(now + 30 * 60 * 1000),
    failureReason: null as string | null,
  });
  const student = db.get<any>("students", inv.studentId);
  try {
    const session = await gateway.createCheckout({
      tenantId,
      invoiceId,
      studentId: String(inv.studentId),
      amountBdt: amount,
      currency: "BDT",
      customerName: studentName(student) || "Guardian",
      customerPhone: actor.phone || "01700000000",
      customerEmail: actor.email,
      callbackUrl: callbackUrl(input.gateway, tenantId, row.id),
      idempotencyKey: `${invoiceId}:${row.id}`,
      metadata: { invoiceNo: String(inv.invoiceNo || "") },
    });
    return db.update("online_payments", row.id, {
      sessionId: session.sessionId,
      redirectUrl: session.redirectUrl,
      expiresAt: session.expiresAt,
    });
  } catch (e) {
    db.update("online_payments", row.id, { status: "failed", failureReason: String((e as Error).message).slice(0, 300) });
    throw new AppError(502, "The payment gateway did not start the checkout. Please try again.");
  }
}

export interface ConfirmOutcome {
  status: "paid" | "already_paid" | "failed" | "cancelled" | "needs_review";
  ref: string;
  invoiceId?: string;
  receiptNo?: string;
  message?: string;
}

const sha = (v: string) => crypto.createHash("sha256").update(v).digest("hex").slice(0, 12);

/**
 * Verify a gateway callback or IPN for one pending checkout. Must run inside the tenant's RLS
 * context. Safe to call more than once for the same payment.
 */
export async function confirmOnlinePayment(
  tenantId: string,
  gatewayCode: OnlineGateway,
  ref: string,
  payload: Record<string, unknown>,
  signature?: string
): Promise<ConfirmOutcome> {
  const row = db.get<any>("online_payments", ref);
  if (!row || row.gateway !== gatewayCode) return { status: "failed", ref, message: "Unknown payment session" };
  if (row.status === "paid") return { status: "already_paid", ref, invoiceId: row.invoiceId, receiptNo: row.receiptNo };
  if (row.status !== "pending") return { status: row.status === "cancelled" ? "cancelled" : "failed", ref, invoiceId: row.invoiceId };

  // A session id in the callback (bKash paymentID, SSLCommerz tran_id) must be the one we created.
  const sessionInPayload = String(payload.paymentID || payload.tran_id || "").trim();
  if (sessionInPayload && row.sessionId && sessionInPayload !== row.sessionId) {
    return { status: "failed", ref, invoiceId: row.invoiceId, message: "Session mismatch" };
  }

  const gateway = container.providerResolver.resolvePaymentGateway(gatewayCode, tenantId);
  const result = await gateway.verifyWebhook(payload, signature);

  if (!result.valid || result.status !== "paid") {
    // Only a clear cancel or failure closes the session. An invalid callback leaves it pending, so a
    // forged request cannot cancel a real payment that is still in progress.
    if (result.valid && (result.status === "failed" || result.status === "cancelled")) {
      db.update("online_payments", ref, { status: result.status, failureReason: `gateway:${result.status}` });
    }
    return { status: result.status === "cancelled" ? "cancelled" : "failed", ref, invoiceId: row.invoiceId };
  }

  const tenantInResult = (result.rawPayload as any)?.tenant;
  const mismatch =
    String(result.invoiceId) !== String(row.invoiceId) ||
    Math.abs(round2(result.amountBdt) - round2(Number(row.amount))) > 0.009 ||
    (tenantInResult && String(tenantInResult) !== tenantId);
  if (mismatch) {
    db.update("online_payments", ref, {
      status: "needs_review",
      transactionId: result.transactionId,
      failureReason: `verified payment does not match the checkout (invoice/amount/tenant) [${sha(JSON.stringify(result))}]`,
    });
    return { status: "needs_review", ref, invoiceId: row.invoiceId, message: "Payment received but needs review by the accounts office" };
  }

  try {
    const { receipt } = await collect(
      row.invoiceId,
      { amount: Number(row.amount), method: RECEIPT_METHOD[gatewayCode], reference: result.transactionId, note: `Online payment (${gatewayCode})` },
      { id: row.initiatedBy || undefined, tenantId }
    );
    db.update("online_payments", ref, { status: "paid", transactionId: result.transactionId, receiptId: receipt.id, receiptNo: receipt.receiptNo, paidAt: new Date() });
    await container.audit.record({
      tenantId,
      actorUserId: row.initiatedBy || null,
      impersonatedByAdminId: null,
      action: "fee.collected_online",
      entityType: "Receipt",
      entityId: receipt.id,
      ipAddress: null,
      metadata: { invoiceId: row.invoiceId, amount: row.amount, gateway: gatewayCode, transactionId: result.transactionId, receiptNo: receipt.receiptNo },
    });
    return { status: "paid", ref, invoiceId: row.invoiceId, receiptNo: receipt.receiptNo };
  } catch (e) {
    // e.g. the balance was settled at the counter while the payer was at the gateway, or the
    // transaction id was already used on another receipt (a replayed callback).
    const already = db.all<any>("receipts", (r) => !r.voidedAt && r.reference && String(r.reference) === String(result.transactionId))[0];
    if (already && already.invoiceId === row.invoiceId) {
      db.update("online_payments", ref, { status: "paid", transactionId: result.transactionId, receiptId: already.id, receiptNo: already.receiptNo });
      return { status: "already_paid", ref, invoiceId: row.invoiceId, receiptNo: already.receiptNo };
    }
    db.update("online_payments", ref, { status: "needs_review", transactionId: result.transactionId, failureReason: String((e as Error).message).slice(0, 300) });
    return { status: "needs_review", ref, invoiceId: row.invoiceId, message: "Payment received but needs review by the accounts office" };
  }
}
