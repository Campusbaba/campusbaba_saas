import crypto from "crypto";
import {
  CheckoutSession,
  CreateCheckoutInput,
  PaymentGatewayPort,
  WebhookVerificationResult,
} from "../../ports/PaymentGatewayPort";

export type FetchLike = (url: string, init?: any) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<any>;
  text(): Promise<string>;
}>;

const defaultFetch: FetchLike = (url, init) => (globalThis as any).fetch(url, init);

class GatewayError extends Error {
  constructor(gateway: string, message: string) {
    super(`[${gateway}] ${message}`);
  }
}

// ─── bKash Tokenized Checkout ──────────────────────────────────────────────────

export interface BkashConfig {
  baseUrl: string; // e.g. https://tokenized.sandbox.bka.sh/v1.2.0-beta
  appKey: string;
  appSecret: string;
  username: string;
  password: string;
  fetchImpl?: FetchLike;
}

/**
 * bKash Tokenized Checkout (grant token -> create -> customer approves -> execute).
 * The callback is never trusted on its own: verifyWebhook() executes/queries the
 * payment against bKash and uses bKash's own trxID, amount and invoice number.
 */
export class BkashTokenizedGatewayAdapter implements PaymentGatewayPort {
  readonly gatewayCode = "bkash";
  readonly simulated = false;
  private token: { idToken: string; expiresAt: number } | null = null;
  private readonly http: FetchLike;

  constructor(private readonly cfg: BkashConfig) {
    if (!cfg.appKey || !cfg.appSecret || !cfg.username || !cfg.password) {
      throw new Error("bKash credentials (app key/secret, username, password) are required");
    }
    this.http = cfg.fetchImpl || defaultFetch;
  }

  private async grantToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.idToken;
    const res = await this.http(`${this.cfg.baseUrl}/tokenized/checkout/token/grant`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        username: this.cfg.username,
        password: this.cfg.password,
      },
      body: JSON.stringify({ app_key: this.cfg.appKey, app_secret: this.cfg.appSecret }),
    });
    const body = await res.json();
    if (!res.ok || !body?.id_token) {
      throw new GatewayError("bkash", `token grant failed: ${body?.statusMessage || res.status}`);
    }
    this.token = { idToken: body.id_token, expiresAt: Date.now() + Number(body.expires_in || 3600) * 1000 };
    return body.id_token;
  }

  private async call(path: string, payload: Record<string, unknown>) {
    const idToken = await this.grantToken();
    const res = await this.http(`${this.cfg.baseUrl}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: idToken,
        "X-APP-Key": this.cfg.appKey,
      },
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    if (!res.ok) throw new GatewayError("bkash", `${path} HTTP ${res.status}`);
    return body;
  }

  async createCheckout(input: CreateCheckoutInput): Promise<CheckoutSession> {
    if (input.amountBdt <= 0) throw new Error("Checkout amount must be positive");
    const body = await this.call("/tokenized/checkout/create", {
      mode: "0011",
      payerReference: input.customerPhone || input.studentId,
      callbackURL: input.callbackUrl,
      amount: input.amountBdt.toFixed(2),
      currency: "BDT",
      intent: "sale",
      merchantInvoiceNumber: input.invoiceId,
    });
    if (body.statusCode !== "0000" || !body.paymentID || !body.bkashURL) {
      throw new GatewayError("bkash", `create failed: ${body.statusMessage || body.statusCode}`);
    }
    return {
      gateway: this.gatewayCode,
      sessionId: body.paymentID,
      redirectUrl: body.bkashURL,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    };
  }

  /** payload = callback query: { paymentID, status: success|failure|cancel } */
  async verifyWebhook(payload: Record<string, unknown>): Promise<WebhookVerificationResult> {
    const paymentID = String(payload.paymentID || payload.paymentId || "");
    const callbackStatus = String(payload.status || "").toLowerCase();
    const fail = (status: WebhookVerificationResult["status"]) => ({
      valid: false,
      gateway: this.gatewayCode,
      transactionId: "",
      invoiceId: "",
      amountBdt: 0,
      status,
    });
    if (!paymentID) return fail("failed");
    if (callbackStatus && callbackStatus !== "success") {
      return fail(callbackStatus === "cancel" ? "cancelled" : "failed");
    }

    let exec = await this.call("/tokenized/checkout/execute", { paymentID });
    if (exec.statusCode !== "0000") {
      // Already executed (e.g. duplicate callback): fall back to status query
      exec = await this.call("/tokenized/checkout/payment/status", { paymentID });
    }
    const completed = String(exec.transactionStatus || "").toLowerCase() === "completed";
    return {
      valid: completed,
      gateway: this.gatewayCode,
      transactionId: String(exec.trxID || ""),
      invoiceId: String(exec.merchantInvoiceNumber || ""),
      amountBdt: Number(exec.amount || 0),
      status: completed ? "paid" : "failed",
      senderPhone: exec.customerMsisdn ? String(exec.customerMsisdn) : undefined,
      rawPayload: { paymentID, trxID: exec.trxID, transactionStatus: exec.transactionStatus },
    };
  }

  async queryTransaction(transactionId: string) {
    const body = await this.call("/tokenized/checkout/general/searchTransaction", { trxID: transactionId });
    if (!body?.trxID) return { transactionId, status: "not_found" as const };
    const completed = String(body.transactionStatus || "").toLowerCase() === "completed";
    return {
      transactionId,
      status: (completed ? "paid" : "failed") as "paid" | "failed",
      amountBdt: Number(body.amount || 0),
    };
  }

  async refund(transactionId: string, amountBdt: number, reason: string) {
    if (amountBdt <= 0) throw new Error("Refund amount must be positive");
    const search = await this.call("/tokenized/checkout/general/searchTransaction", { trxID: transactionId });
    const body = await this.call("/tokenized/checkout/payment/refund", {
      paymentID: search.paymentID,
      trxID: transactionId,
      amount: amountBdt.toFixed(2),
      sku: "fee",
      reason: reason.slice(0, 255),
    });
    if (!body.refundTrxID) throw new GatewayError("bkash", `refund failed: ${body.statusMessage || "unknown"}`);
    return {
      refundId: String(body.refundTrxID),
      status: (String(body.transactionStatus).toLowerCase() === "completed" ? "refunded" : "pending") as
        | "refunded"
        | "pending",
    };
  }
}

// ─── SSLCommerz ────────────────────────────────────────────────────────────────

export interface SslCommerzConfig {
  storeId: string;
  storePassword: string;
  sandbox: boolean;
  /** Server-to-server IPN endpoint, e.g. https://api.campusbaba.com/api/v1/payments/webhooks/sslcommerz */
  ipnUrl: string;
  fetchImpl?: FetchLike;
}

/**
 * SSLCommerz Hosted Payment (v4). The IPN/redirect payload is validated with the
 * Validation API (val_id) and the amount/currency are re-checked before accepting it.
 */
export class SslCommerzGatewayAdapter implements PaymentGatewayPort {
  readonly gatewayCode = "sslcommerz";
  readonly simulated = false;
  private readonly base: string;
  private readonly http: FetchLike;

  constructor(private readonly cfg: SslCommerzConfig) {
    if (!cfg.storeId || !cfg.storePassword) throw new Error("SSLCommerz store id and password are required");
    this.base = cfg.sandbox ? "https://sandbox.sslcommerz.com" : "https://securepay.sslcommerz.com";
    this.http = cfg.fetchImpl || defaultFetch;
  }

  private qs(params: Record<string, string>) {
    return new URLSearchParams(params).toString();
  }

  async createCheckout(input: CreateCheckoutInput): Promise<CheckoutSession> {
    if (input.amountBdt <= 0) throw new Error("Checkout amount must be positive");
    const tranId = `CB-${crypto.createHash("sha256").update(`${input.tenantId}:${input.idempotencyKey}`).digest("hex").slice(0, 20)}`;
    const form = this.qs({
      store_id: this.cfg.storeId,
      store_passwd: this.cfg.storePassword,
      total_amount: input.amountBdt.toFixed(2),
      currency: "BDT",
      tran_id: tranId,
      success_url: input.callbackUrl,
      fail_url: input.callbackUrl,
      cancel_url: input.callbackUrl,
      ipn_url: this.cfg.ipnUrl,
      cus_name: input.customerName || "Guardian",
      cus_email: input.customerEmail || "guardian@campusbaba.com",
      cus_phone: input.customerPhone || "01700000000",
      cus_add1: "Bangladesh",
      cus_city: "Dhaka",
      cus_country: "Bangladesh",
      shipping_method: "NO",
      product_name: "Tuition fee",
      product_category: "Education",
      product_profile: "non-physical-goods",
      value_a: input.invoiceId,
      value_b: input.tenantId,
      value_c: input.studentId,
    });
    const res = await this.http(`${this.base}/gwprocess/v4/api.php`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
    });
    const body = await res.json();
    if (String(body.status).toUpperCase() !== "SUCCESS" || !body.GatewayPageURL) {
      throw new GatewayError("sslcommerz", `session failed: ${body.failedreason || body.status}`);
    }
    return {
      gateway: this.gatewayCode,
      sessionId: tranId,
      redirectUrl: body.GatewayPageURL,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    };
  }

  async verifyWebhook(payload: Record<string, unknown>): Promise<WebhookVerificationResult> {
    const valId = String(payload.val_id || "");
    const invalid = (status: WebhookVerificationResult["status"]): WebhookVerificationResult => ({
      valid: false,
      gateway: this.gatewayCode,
      transactionId: String(payload.tran_id || ""),
      invoiceId: String(payload.value_a || ""),
      amountBdt: 0,
      status,
    });
    if (!valId) {
      const st = String(payload.status || "").toUpperCase();
      return invalid(st === "CANCELLED" ? "cancelled" : "failed");
    }
    const res = await this.http(
      `${this.base}/validator/api/validationserverAPI.php?${this.qs({
        val_id: valId,
        store_id: this.cfg.storeId,
        store_passwd: this.cfg.storePassword,
        format: "json",
      })}`
    );
    const v = await res.json();
    const status = String(v.status || "").toUpperCase();
    const ok = (status === "VALID" || status === "VALIDATED") && String(v.currency_type || v.currency || "BDT") === "BDT";
    if (!ok) return invalid("failed");
    // Reject tampered callbacks: the gateway's own record must match what was posted
    if (payload.tran_id && String(payload.tran_id) !== String(v.tran_id)) return invalid("failed");
    return {
      valid: true,
      gateway: this.gatewayCode,
      transactionId: String(v.tran_id),
      invoiceId: String(v.value_a || ""),
      amountBdt: Number(v.currency_amount || v.amount || 0),
      status: "paid",
      rawPayload: { val_id: valId, bank_tran_id: v.bank_tran_id, tran_id: v.tran_id, tenant: v.value_b },
    };
  }

  async queryTransaction(transactionId: string) {
    const res = await this.http(
      `${this.base}/validator/api/merchantTransIDvalidationAPI.php?${this.qs({
        tran_id: transactionId,
        store_id: this.cfg.storeId,
        store_passwd: this.cfg.storePassword,
        format: "json",
      })}`
    );
    const body = await res.json();
    const element = Array.isArray(body.element) ? body.element[0] : null;
    if (!element) return { transactionId, status: "not_found" as const };
    const st = String(element.status || "").toUpperCase();
    return {
      transactionId,
      status: (st === "VALID" || st === "VALIDATED" ? "paid" : st === "PENDING" ? "pending_verification" : "failed") as
        | "paid"
        | "failed"
        | "pending_verification",
      amountBdt: Number(element.amount || 0),
    };
  }

  async refund(transactionId: string, amountBdt: number, reason: string) {
    if (amountBdt <= 0) throw new Error("Refund amount must be positive");
    const res = await this.http(
      `${this.base}/validator/api/merchantTransIDvalidationAPI.php?${this.qs({
        bank_tran_id: transactionId,
        refund_amount: amountBdt.toFixed(2),
        refund_remarks: reason.slice(0, 200),
        store_id: this.cfg.storeId,
        store_passwd: this.cfg.storePassword,
        format: "json",
      })}`
    );
    const body = await res.json();
    if (String(body.APIConnect).toUpperCase() !== "DONE") {
      throw new GatewayError("sslcommerz", `refund failed: ${body.errorReason || body.APIConnect}`);
    }
    return {
      refundId: String(body.refund_ref_id || ""),
      status: (String(body.status).toLowerCase() === "success" ? "refunded" : "pending") as "refunded" | "pending",
    };
  }
}
