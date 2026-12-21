import crypto from "crypto";
import { SmsPort, SmsSendResult, SmsDeliveryReport } from "../../ports/SmsPort";
import {
  calculateSmsSegments,
  validateBtrcSenderId,
  isWithinBtrcPromotionalWindow,
  normalizeBdMsisdn,
} from "../../domain/sms/BtrcSmsPolicy";

export type SmsFetchLike = (url: string, init?: any) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<any>;
  text(): Promise<string>;
}>;

export interface SmsAdapterOptions {
  senderId?: string;
  apiKey?: string;
  /** Injected HTTP client (tests); defaults to global fetch. */
  fetchImpl?: SmsFetchLike;
  /** Console driver only: suppress printing (tests). */
  quiet?: boolean;
}

type DriverName = "console" | "bulksmsbd" | "alpha" | "ssl_wireless";

/**
 * Shared BTRC rules (number format, sender ID, promotional window, GSM-7/UCS-2 segments).
 * Subclasses implement `dispatch()` against the real gateway API.
 */
export abstract class BaseBtrcSmsAdapter implements SmsPort {
  readonly driverName: DriverName;
  protected readonly defaultSenderId: string;
  protected readonly apiKey: string;
  protected readonly http: SmsFetchLike;
  protected readonly quiet: boolean;

  constructor(driverName: DriverName, opts: SmsAdapterOptions | string = {}) {
    const o: SmsAdapterOptions = typeof opts === "string" ? { senderId: opts } : opts;
    this.quiet = !!o.quiet;
    this.driverName = driverName;
    this.defaultSenderId = o.senderId || "CAMPUSBABA";
    this.apiKey = o.apiKey || "";
    this.http = o.fetchImpl || ((url, init) => (globalThis as any).fetch(url, init));
  }

  protected abstract dispatch(input: {
    msisdn: string;
    text: string;
    senderId: string;
    unicode: boolean;
    clientRef: string;
  }): Promise<{ gatewayMessageId: string; status: SmsSendResult["status"] }>;

  async send(
    to: string,
    text: string,
    opts?: { unicode?: boolean; senderId?: string; isPromotional?: boolean; tenantId?: string }
  ): Promise<SmsSendResult> {
    const msisdn = normalizeBdMsisdn(to);
    if (!msisdn) throw new Error(`Invalid Bangladesh mobile number: ${to}`);
    if (!text || text.trim().length === 0) throw new Error("SMS text cannot be empty");

    const senderId = opts?.senderId || this.defaultSenderId;
    const isNumericSender = /^\+?\d+$/.test(senderId);
    const senderCheck = validateBtrcSenderId(senderId, isNumericSender ? "non_masking" : "masking");
    if (!senderCheck.valid) throw new Error(senderCheck.reason || "Invalid BTRC Sender ID");

    if (opts?.isPromotional && !isWithinBtrcPromotionalWindow()) {
      throw new Error(
        "BTRC compliance: Promotional SMS can only be sent between 09:00 AM and 09:00 PM Asia/Dhaka time"
      );
    }

    const seg = calculateSmsSegments(text);
    const clientRef = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
    const sent = await this.dispatch({
      msisdn,
      text,
      senderId,
      unicode: opts?.unicode ?? seg.encoding === "UCS_2",
      clientRef,
    });

    return {
      success: sent.status !== "failed",
      gatewayMessageId: sent.gatewayMessageId,
      gateway: this.driverName,
      encoding: seg.encoding,
      characterCount: seg.characterCount,
      segmentCount: seg.segmentCount,
      status: sent.status,
    };
  }

  async getBalance(): Promise<{ credits: number; currency: string }> {
    return { credits: -1, currency: "UNKNOWN" };
  }

  parseDeliveryReport(payload: Record<string, unknown>): SmsDeliveryReport {
    const id = String(payload.messageId || payload.message_id || payload.sms_id || payload.request_id || payload.id || "");
    const rawStatus = String(payload.status || payload.dlr_status || "").toLowerCase();
    const status: SmsDeliveryReport["status"] =
      rawStatus.includes("deliv") || rawStatus === "success" || rawStatus === "200"
        ? "delivered"
        : rawStatus.includes("fail") || rawStatus.includes("err") || rawStatus.includes("undeliv")
          ? "failed"
          : "queued";
    return {
      gatewayMessageId: id,
      status,
      deliveredAt: status === "delivered" ? new Date() : undefined,
      errorCode: status === "failed" ? String(payload.errorCode || "DELIVERY_FAILED") : undefined,
    };
  }

  protected requireKey() {
    if (!this.apiKey) throw new Error(`${this.driverName}: SMS_API_KEY is not configured`);
  }
}

/** Development driver: prints the message instead of sending it. Refused in production by config validation. */
export class ConsoleSmsAdapter extends BaseBtrcSmsAdapter {
  constructor(opts: SmsAdapterOptions | string = "CAMPUSBABA") {
    super("console", opts);
  }
  protected async dispatch(input: { msisdn: string; text: string; senderId: string; clientRef: string }) {
    if (!this.quiet) {
      console.log(`📱 [SMS console] to ${input.msisdn} from ${input.senderId}: ${input.text}`);
    }
    return { gatewayMessageId: `CONSOLE-${input.clientRef}`, status: "sent" as const };
  }
}

/** BulkSMSBD — http://bulksmsbd.net/api/smsapi */
export class BulkSmsBdAdapter extends BaseBtrcSmsAdapter {
  constructor(opts: SmsAdapterOptions | string = "CAMPUSBABA") {
    super("bulksmsbd", opts);
  }
  protected async dispatch(input: { msisdn: string; text: string; senderId: string; clientRef: string }) {
    this.requireKey();
    const qs = new URLSearchParams({
      api_key: this.apiKey,
      type: "text",
      number: input.msisdn,
      senderid: input.senderId,
      message: input.text,
    });
    const res = await this.http(`https://bulksmsbd.net/api/smsapi?${qs.toString()}`, { method: "GET" });
    const body = await res.json().catch(() => ({}));
    const code = Number(body.response_code ?? body.code);
    if (code !== 202) {
      throw new Error(`bulksmsbd: send failed (${code || res.status}) ${body.error_message || body.success_message || ""}`.trim());
    }
    return { gatewayMessageId: String(body.message_id || body.request_id || `BULKSMSBD-${input.clientRef}`), status: "sent" as const };
  }
  async getBalance() {
    this.requireKey();
    const res = await this.http(`https://bulksmsbd.net/api/getBalanceApi?api_key=${encodeURIComponent(this.apiKey)}`);
    const body = await res.json().catch(() => ({}));
    return { credits: Number(body.balance ?? -1), currency: "BDT" };
  }
}

/** Alpha SMS (sms.net.bd) — https://api.sms.net.bd/sendsms */
export class AlphaSmsAdapter extends BaseBtrcSmsAdapter {
  constructor(opts: SmsAdapterOptions | string = "CAMPUSBABA") {
    super("alpha", opts);
  }
  protected async dispatch(input: { msisdn: string; text: string; senderId: string; clientRef: string }) {
    this.requireKey();
    const form = new URLSearchParams({ api_key: this.apiKey, msg: input.text, to: input.msisdn, sender_id: input.senderId });
    const res = await this.http("https://api.sms.net.bd/sendsms", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    const body = await res.json().catch(() => ({}));
    if (Number(body.error) !== 0) throw new Error(`alpha: send failed (${body.error}) ${body.msg || ""}`.trim());
    return { gatewayMessageId: String(body.data?.request_id || `ALPHA-${input.clientRef}`), status: "sent" as const };
  }
  async getBalance() {
    this.requireKey();
    const res = await this.http(`https://api.sms.net.bd/user/balance/?api_key=${encodeURIComponent(this.apiKey)}`);
    const body = await res.json().catch(() => ({}));
    return { credits: Number(body.data?.balance ?? -1), currency: "BDT" };
  }
}

/** SSL Wireless SMS Plus v3 — https://smsplus.sslwireless.com/api/v3/send-sms */
export class SslWirelessSmsAdapter extends BaseBtrcSmsAdapter {
  constructor(opts: SmsAdapterOptions | string = "CAMPUSBABA") {
    super("ssl_wireless", opts);
  }
  protected async dispatch(input: { msisdn: string; text: string; senderId: string; clientRef: string }) {
    this.requireKey();
    const res = await this.http("https://smsplus.sslwireless.com/api/v3/send-sms", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ api_token: this.apiKey, sid: input.senderId, msisdn: input.msisdn, sms: input.text, csms_id: input.clientRef }),
    });
    const body = await res.json().catch(() => ({}));
    if (String(body.status).toUpperCase() !== "SUCCESS") {
      throw new Error(`ssl_wireless: send failed (${body.status_code || res.status}) ${body.error_message || ""}`.trim());
    }
    const ref = Array.isArray(body.smsinfo) && body.smsinfo[0]?.reference_id;
    return { gatewayMessageId: String(ref || `SSLW-${input.clientRef}`), status: "sent" as const };
  }
}

/** Builds the SMS adapter for a driver name. */
export function createSmsAdapter(driver: string, opts: SmsAdapterOptions): SmsPort {
  switch (driver) {
    case "bulksmsbd":
      return new BulkSmsBdAdapter(opts);
    case "alpha":
      return new AlphaSmsAdapter(opts);
    case "ssl_wireless":
      return new SslWirelessSmsAdapter(opts);
    default:
      return new ConsoleSmsAdapter(opts);
  }
}
