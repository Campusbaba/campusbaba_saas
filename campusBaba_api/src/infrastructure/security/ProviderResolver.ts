import { DurableCollection } from "../../ports/PersistencePort";
import { mapCollection } from "../../shared/durableMap";
import { SmsPort } from "../../ports/SmsPort";
import { PaymentGatewayPort } from "../../ports/PaymentGatewayPort";
import { EnvelopeCrypto, EncryptedEnvelope } from "./envelope-crypto";
import { createSmsAdapter } from "../sms/sms.adapters";
import { BkashTokenizedGatewayAdapter, SslCommerzGatewayAdapter } from "../payments/gateways";

/**
 * Resolves the appropriate SMS or Payment Gateway Adapter for a specific tenant.
 * - If the tenant has configured and enabled encrypted credentials in `provider_credentials`,
 *   decrypts them on-demand using `EnvelopeCrypto` and returns a tenant-scoped adapter.
 * - Otherwise returns the platform default adapter.
 */
/** Fields each provider needs; validated when a tenant saves credentials (not at payment time). */
const REQUIRED_SECRET_KEYS: Record<string, string[]> = {
  "payment:bkash": ["appKey", "appSecret", "username", "password"],
  "payment:sslcommerz": ["storeId", "storePassword"],
  "sms:bulksmsbd": ["apiKey"],
  "sms:alpha": ["apiKey"],
  "sms:ssl_wireless": ["apiKey"],
};

export class ProviderResolver {
  private readonly crypto: EnvelopeCrypto;
  private readonly defaultSms: SmsPort;
  private readonly defaultPaymentGateways: Map<string, PaymentGatewayPort>;
  private readonly tenantCredentialStore = new Map<
    string,
    { providerCode: string; envelope: EncryptedEnvelope }
  >();

  private readonly gatewayDefaults: { bkashBaseUrl: string; sslcommerzIpnUrl: string };

  constructor(opts: {
    encryptionKey: string;
    defaultSms: SmsPort;
    defaultPaymentGateways: PaymentGatewayPort[];
    gatewayDefaults?: { bkashBaseUrl: string; sslcommerzIpnUrl: string };
  }) {
    this.gatewayDefaults = opts.gatewayDefaults || {
      bkashBaseUrl: "https://tokenized.sandbox.bka.sh/v1.2.0-beta",
      sslcommerzIpnUrl: "http://localhost:5001/api/v1/public/payments/sslcommerz/ipn",
    };
    this.crypto = new EnvelopeCrypto(opts.encryptionKey);
    this.defaultSms = opts.defaultSms;
    this.defaultPaymentGateways = new Map(
      opts.defaultPaymentGateways.map((g) => [g.gatewayCode, g])
    );
  }

  durableCollections(): DurableCollection[] {
    // Only AES-256-GCM envelopes are persisted; plaintext secrets never leave this class.
    return [mapCollection("security.provider_credentials", this.tenantCredentialStore)];
  }

  setTenantCredential(params: {
    tenantId: string;
    capability: "sms" | "payment";
    providerCode: string;
    secrets: Record<string, unknown>;
  }): EncryptedEnvelope {
    const required = REQUIRED_SECRET_KEYS[`${params.capability}:${params.providerCode}`];
    if (required) {
      const missing = required.filter((k) => !String((params.secrets as any)?.[k] ?? "").trim());
      if (missing.length) {
        throw new Error(`Missing ${params.providerCode} credential field(s): ${missing.join(", ")}`);
      }
    }
    const envelope = this.crypto.encryptJson(params.secrets);
    const key = `${params.tenantId}:${params.capability}:${params.providerCode}`;
    this.tenantCredentialStore.set(key, {
      providerCode: params.providerCode,
      envelope,
    });
    return envelope;
  }

  resolveSms(tenantId?: string, preferredDriver?: string): SmsPort {
    if (tenantId) {
      const drivers = preferredDriver ? [preferredDriver] : ["bulksmsbd", "alpha", "ssl_wireless"];
      for (const driver of drivers) {
        const entry = this.tenantCredentialStore.get(`${tenantId}:sms:${driver}`);
        if (!entry) continue;
        const secrets = this.crypto.decryptJson<{ senderId?: string; apiKey?: string }>(entry.envelope);
        return createSmsAdapter(driver, { senderId: secrets.senderId || "CAMPUSBABA", apiKey: secrets.apiKey });
      }
    }
    return this.defaultSms;
  }

  /** Whether the tenant has its own (encrypted) credentials for a provider. */
  hasTenantCredential(tenantId: string, capability: "sms" | "payment", providerCode: string): boolean {
    return this.tenantCredentialStore.has(`${tenantId}:${capability}:${providerCode}`);
  }

  resolvePaymentGateway(
    gatewayCode: "manual" | "sslcommerz" | "bkash" | "nagad" | "aamarpay",
    tenantId?: string
  ): PaymentGatewayPort {
    if (tenantId) {
      const entry = this.tenantCredentialStore.get(`${tenantId}:payment:${gatewayCode}`);
      if (entry) {
        const secrets = this.crypto.decryptJson<Record<string, string>>(entry.envelope);
        if (gatewayCode === "bkash") {
          return new BkashTokenizedGatewayAdapter({
            baseUrl: secrets.baseUrl || this.gatewayDefaults.bkashBaseUrl,
            appKey: secrets.appKey,
            appSecret: secrets.appSecret,
            username: secrets.username,
            password: secrets.password,
          });
        }
        if (gatewayCode === "sslcommerz") {
          return new SslCommerzGatewayAdapter({
            storeId: secrets.storeId,
            storePassword: secrets.storePassword,
            sandbox: secrets.sandbox !== "false",
            ipnUrl: this.gatewayDefaults.sslcommerzIpnUrl,
          });
        }
      }
    }

    const fallback = this.defaultPaymentGateways.get(gatewayCode);
    if (!fallback) {
      throw new Error(`Payment gateway '${gatewayCode}' is not enabled`);
    }
    return fallback;
  }
}
