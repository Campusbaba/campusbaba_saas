import { env, parseEnv, ENV_KEYS, ParsedEnv } from "./env";

export interface AppConfig {
  readonly env: ParsedEnv;
  readonly app: {
    readonly name: string;
    readonly nodeEnv: ParsedEnv["NODE_ENV"];
    readonly port: number;
    readonly baseDomain: string;
    readonly logLevel: ParsedEnv["LOG_LEVEL"];
    readonly isRender: boolean;
    readonly keepAliveUrl: string;
    readonly keepAliveIntervalMs: number;
  };
  readonly tenancy: {
    readonly reservedSubdomains: ReadonlySet<string>;
    readonly resolutionMode: "host" | "host_or_header";
    readonly corsAllowedOrigins: readonly string[];
  };
  readonly database: {
    readonly driver: "memory" | "postgres";
    readonly url: string;
    readonly adminUrl: string;
    readonly poolMax: number;
    readonly ssl: boolean;
    readonly rlsRole: string;
    readonly allowMissingRlsRole: boolean;
  };
  readonly publicUrls: {
    readonly api: string;
    readonly app: string;
  };
  readonly auth: {
    readonly platformSecret: string;
    readonly turnstileSecret: string;
    readonly signupRequireOtp: boolean;
    readonly accessSecret: string;
    readonly refreshSecret: string;
    readonly accessTtl: string;
    readonly refreshTtl: string;
    readonly cookieDomainMode: "host-only";
    readonly encryptionKey: string;
    readonly superAdminBootstrapEmail: string;
    readonly superAdminBootstrapToken: string;
  };
  readonly drivers: {
    readonly storage: ParsedEnv["STORAGE_DRIVER"];
    readonly cache: ParsedEnv["CACHE_DRIVER"];
    readonly queue: ParsedEnv["QUEUE_DRIVER"];
    readonly sms: ParsedEnv["SMS_DRIVER"];
    readonly email: ParsedEnv["EMAIL_DRIVER"];
    readonly pdf: ParsedEnv["PDF_DRIVER"];
    readonly payments: readonly string[];
  };
  readonly integrations: {
    readonly resendApiKey: string;
    readonly gotenbergUrl: string;
    readonly emailFrom: string;
  };
  readonly jobs: {
    readonly enabled: boolean;
  };
  readonly demo: {
    /** Tenant slugs that may be reset to demo data. Never includes a real customer unless configured. */
    readonly tenants: string[];
    readonly autoResetHours: number;
  };
  readonly storage: {
    readonly driver: ParsedEnv["STORAGE_DRIVER"];
    readonly bucket: string;
    readonly localDir: string;
    readonly publicBaseUrl: string;
    readonly signedUrlTtlSeconds: number;
    readonly maxUploadBytes: number;
    readonly allowedMimeTypes: ReadonlySet<string>;
    readonly r2: {
      readonly accountId: string;
      readonly accessKeyId: string;
      readonly secretAccessKey: string;
      readonly bucket: string;
      readonly endpoint: string;
    };
  };
  readonly features: {
    readonly library: boolean;
    readonly transport: boolean;
    readonly hostel: boolean;
    readonly sms: boolean;
    readonly onlinePayments: boolean;
    readonly coachingBatches: boolean;
  };
}

export function buildConfig(parsed: ParsedEnv = env): AppConfig {
  const reserved = new Set(
    parsed.RESERVED_SUBDOMAINS.split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );

  const corsOrigins = parsed.CORS_ALLOWED_ORIGINS.split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const allowedMimes = new Set(
    parsed.STORAGE_ALLOWED_MIME.split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );

  const paymentDrivers = parsed.PAYMENT_DRIVERS.split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const isRender = Boolean(process.env.RENDER);
  const renderExternalUrl = (process.env.RENDER_EXTERNAL_URL || "").trim().replace(/\/$/, "");
  const configuredApiUrl = parsed.API_PUBLIC_URL.trim().replace(/\/$/, "");
  const resolvedApiPublicUrl =
    configuredApiUrl &&
    !configuredApiUrl.includes("localhost") &&
    !configuredApiUrl.includes("127.0.0.1") &&
    !configuredApiUrl.includes("your-api.onrender.com")
      ? configuredApiUrl
      : renderExternalUrl || configuredApiUrl;

  const keepAliveUrl =
    isRender && /^https?:\/\//i.test(resolvedApiPublicUrl) && !resolvedApiPublicUrl.includes("localhost")
      ? `${resolvedApiPublicUrl}/health`
      : "";

  const isRemotePostgresUrl =
    Boolean(parsed.DATABASE_URL) &&
    !parsed.DATABASE_URL.includes("localhost") &&
    !parsed.DATABASE_URL.includes("127.0.0.1");

  const resolvedDbDriver: "memory" | "postgres" =
    parsed.DB_DRIVER || (parsed.NODE_ENV === "test" ? "memory" : "postgres");

  return Object.freeze({
    env: parsed,
    app: Object.freeze({
      name: parsed.APP_NAME,
      nodeEnv: parsed.NODE_ENV,
      port: parseInt(parsed.PORT, 10) || 5001,
      baseDomain: parsed.APP_BASE_DOMAIN.toLowerCase(),
      logLevel: parsed.LOG_LEVEL,
      isRender,
      keepAliveUrl,
      keepAliveIntervalMs: 14 * 60 * 1000,
    }),
    tenancy: Object.freeze({
      reservedSubdomains: reserved,
      resolutionMode: parsed.TENANT_RESOLUTION,
      corsAllowedOrigins: Object.freeze(corsOrigins),
    }),
    database: Object.freeze({
      driver: resolvedDbDriver,
      url: parsed.DATABASE_URL,
      adminUrl: parsed.DATABASE_ADMIN_URL,
      poolMax: parsed.DB_POOL_MAX,
      ssl: parsed.DB_SSL === "true" || (isRemotePostgresUrl && !process.env.DB_SSL),
      rlsRole: parsed.DB_RLS_ROLE,
      allowMissingRlsRole: parsed.NODE_ENV !== "production",
    }),
    publicUrls: Object.freeze({
      api: resolvedApiPublicUrl,
      app: parsed.APP_PUBLIC_URL.replace(/\/$/, ""),
    }),
    auth: Object.freeze({
      // Separate signing key for RMS/platform tokens so a tenant token can never verify as platform.
      platformSecret:
        parsed.PLATFORM_JWT_SECRET ||
        require("crypto")
          .createHash("sha256")
          .update(`platform:${parsed.JWT_ACCESS_SECRET || parsed.JWT_SECRET}`)
          .digest("hex"),
      turnstileSecret: parsed.TURNSTILE_SECRET_KEY,
      signupRequireOtp: parsed.SIGNUP_REQUIRE_OTP === "true",
      accessSecret: parsed.JWT_ACCESS_SECRET || parsed.JWT_SECRET,
      refreshSecret: parsed.JWT_REFRESH_SECRET,
      accessTtl: parsed.ACCESS_TTL || parsed.JWT_EXPIRES_IN,
      refreshTtl: parsed.REFRESH_TTL,
      cookieDomainMode: parsed.COOKIE_DOMAIN_MODE,
      encryptionKey: parsed.APP_ENCRYPTION_KEY,
      superAdminBootstrapEmail: parsed.SUPERADMIN_BOOTSTRAP_EMAIL,
      superAdminBootstrapToken: parsed.SUPERADMIN_BOOTSTRAP_TOKEN,
    }),
    drivers: Object.freeze({
      storage: parsed.STORAGE_DRIVER,
      cache: parsed.CACHE_DRIVER,
      queue: parsed.QUEUE_DRIVER,
      sms: parsed.SMS_DRIVER,
      email: parsed.EMAIL_DRIVER,
      pdf: parsed.PDF_DRIVER,
      payments: Object.freeze(paymentDrivers),
    }),
    integrations: Object.freeze({
      resendApiKey: parsed.RESEND_API_KEY,
      gotenbergUrl: parsed.GOTENBERG_URL,
      emailFrom: `CampusBaba <no-reply@${parsed.APP_BASE_DOMAIN}>`,
    }),
    jobs: Object.freeze({ enabled: parsed.JOBS_ENABLED }),
    demo: Object.freeze({
      tenants: (parsed.DEMO_TENANTS ?? (parsed.NODE_ENV === "production" ? "" : "demo"))
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((s) => /^[a-z0-9][a-z0-9-]{1,62}$/.test(s)),
      autoResetHours: parsed.DEMO_AUTO_RESET_HOURS,
    }),
    storage: Object.freeze({
      driver: parsed.STORAGE_DRIVER,
      bucket: parsed.R2_BUCKET || parsed.STORAGE_BUCKET,
      localDir: parsed.STORAGE_LOCAL_DIR,
      publicBaseUrl: parsed.STORAGE_PUBLIC_BASE_URL,
      signedUrlTtlSeconds: parsed.STORAGE_SIGNED_URL_TTL,
      maxUploadBytes: parsed.STORAGE_MAX_UPLOAD_MB * 1024 * 1024,
      allowedMimeTypes: allowedMimes,
      r2: Object.freeze({
        accountId: parsed.R2_ACCOUNT_ID,
        accessKeyId: parsed.R2_ACCESS_KEY_ID,
        secretAccessKey: parsed.R2_SECRET_ACCESS_KEY,
        bucket: parsed.R2_BUCKET || parsed.STORAGE_BUCKET,
        endpoint:
          parsed.R2_ENDPOINT ||
          (parsed.R2_ACCOUNT_ID
            ? `https://${parsed.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
            : ""),
      }),
    }),
    features: Object.freeze({
      library: parsed.FEATURE_LIBRARY === "true",
      transport: parsed.FEATURE_TRANSPORT === "true",
      hostel: parsed.FEATURE_HOSTEL === "true",
      sms: parsed.FEATURE_SMS === "true",
      onlinePayments: parsed.FEATURE_ONLINE_PAYMENTS === "true",
      coachingBatches: parsed.FEATURE_COACHING_BATCHES === "true",
    }),
  });
}

export const config = buildConfig(env);
export { env, parseEnv, ENV_KEYS };
