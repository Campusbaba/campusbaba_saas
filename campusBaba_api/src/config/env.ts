import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: ".env.local" });
dotenv.config();

export const ENV_KEYS = [
  // --- App ---
  "NODE_ENV",
  "APP_NAME",
  "APP_BASE_DOMAIN",
  "PORT",
  "LOG_LEVEL",
  // --- Tenancy ---
  "RESERVED_SUBDOMAINS",
  "TENANT_RESOLUTION",
  "CORS_ALLOWED_ORIGINS",
  // --- Database (PostgreSQL 16 + RLS) ---
  "DATABASE_URL",
  "DATABASE_ADMIN_URL",
  "DB_POOL_MAX",
  "DB_SSL",
  "DB_DRIVER",
  "PGLITE_DATA_DIR",
  "DB_RLS_ROLE",
  // --- Auth & Security ---
  "JWT_SECRET",
  "JWT_ACCESS_SECRET",
  "JWT_REFRESH_SECRET",
  "JWT_EXPIRES_IN",
  "ACCESS_TTL",
  "REFRESH_TTL",
  "COOKIE_DOMAIN_MODE",
  "APP_ENCRYPTION_KEY",
  "SUPERADMIN_BOOTSTRAP_EMAIL",
  "SUPERADMIN_BOOTSTRAP_TOKEN",
  "PLATFORM_JWT_SECRET",
  "TURNSTILE_SECRET_KEY",
  "SIGNUP_REQUIRE_OTP",
  "API_PUBLIC_URL",
  "APP_PUBLIC_URL",
  // --- Cache & Queue ---
  "CACHE_DRIVER",
  "REDIS_URL",
  "QUEUE_DRIVER",
  // --- Storage (Cloudflare R2 / S3 / MinIO / Local) ---
  "STORAGE_DRIVER",
  "STORAGE_BUCKET",
  "STORAGE_LOCAL_DIR",
  "STORAGE_PUBLIC_BASE_URL",
  "STORAGE_SIGNED_URL_TTL",
  "STORAGE_MAX_UPLOAD_MB",
  "STORAGE_ALLOWED_MIME",
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET",
  "R2_ENDPOINT",
  // --- SMS / Email / Payments ---
  "SMS_DRIVER",
  "SMS_API_KEY",
  "SMS_SENDER_ID",
  "EMAIL_DRIVER",
  "EMAIL_FROM",
  "PAYMENT_DRIVERS",
  "BKASH_APP_KEY",
  "BKASH_APP_SECRET",
  "NAGAD_MERCHANT_ID",
  "SSLCOMMERZ_STORE_ID",
  "SSLCOMMERZ_STORE_PASS",
  "AAMARPAY_STORE_ID",
  "AAMARPAY_SIGNATURE_KEY",
  "BKASH_USERNAME",
  "BKASH_PASSWORD",
  "BKASH_BASE_URL",
  "SSLCOMMERZ_SANDBOX",
  "RESEND_API_KEY",
  "PDF_DRIVER",
  "GOTENBERG_URL",
  // --- Background jobs ---
  "JOBS_ENABLED",
  // --- Demo workspaces ---
  "DEMO_TENANTS",
  "DEMO_AUTO_RESET_HOURS",
  // --- Feature Flags ---
  "FEATURE_LIBRARY",
  "FEATURE_TRANSPORT",
  "FEATURE_HOSTEL",
  "FEATURE_SMS",
  "FEATURE_ONLINE_PAYMENTS",
  "FEATURE_COACHING_BATCHES",
  // --- Observability ---
  "SENTRY_DSN",
  "OTEL_EXPORTER_OTLP_ENDPOINT",
] as const;

export const baseEnvSchema = z.object({
  // --- App ---
  NODE_ENV: z
    .enum(["development", "production", "test", "staging"])
    .default("development"),
  APP_NAME: z.string().default("CampusBaba"),
  APP_BASE_DOMAIN: z.string().default("campusbaba.com"),
  PORT: z.string().default("5001"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),

  // --- Tenancy ---
  RESERVED_SUBDOMAINS: z
    .string()
    .default("www,app,api,admin,rms,mail,support,status"),
  TENANT_RESOLUTION: z
    .enum(["host", "host_or_header"])
    .default("host_or_header"),
  CORS_ALLOWED_ORIGINS: z
    .string()
    .default("http://localhost:3000,http://localhost:3001"),

  // --- Database (PostgreSQL 16 + RLS) ---
  DATABASE_URL: z
    .string()
    .default("postgresql://app_user:app_pass@localhost:5432/campusbaba"),
  DATABASE_ADMIN_URL: z
    .string()
    .default("postgresql://app_admin:admin_pass@localhost:5432/campusbaba"),
  DB_POOL_MAX: z.coerce.number().int().min(1).default(20),
  DB_SSL: z.enum(["true", "false"]).default("false"),
  DB_DRIVER: z.enum(["memory", "pglite", "postgres"]).optional(),
  PGLITE_DATA_DIR: z.string().default("./.data/pglite"),
  DB_RLS_ROLE: z.string().regex(/^[a-z_][a-z0-9_]{0,62}$/).default("app_user"),

  // --- Auth & Security ---
  JWT_SECRET: z
    .string()
    .default("dev-only-jwt-secret-key-at-least-32-chars-long"),
  JWT_ACCESS_SECRET: z.string().optional(),
  JWT_REFRESH_SECRET: z
    .string()
    .default("dev-only-refresh-secret-key-at-least-32-chars"),
  JWT_EXPIRES_IN: z.string().default("7d"),
  ACCESS_TTL: z.string().default("7d"),
  REFRESH_TTL: z.string().default("30d"),
  COOKIE_DOMAIN_MODE: z.enum(["host-only"]).default("host-only"),
  APP_ENCRYPTION_KEY: z
    .string()
    .default("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"),
  SUPERADMIN_BOOTSTRAP_EMAIL: z.string().default(""),
  SUPERADMIN_BOOTSTRAP_TOKEN: z.string().default(""),
  PLATFORM_JWT_SECRET: z.string().optional(),
  TURNSTILE_SECRET_KEY: z.string().default(""),
  SIGNUP_REQUIRE_OTP: z.enum(["true", "false"]).default("true"),
  API_PUBLIC_URL: z.string().default("http://localhost:5001"),
  APP_PUBLIC_URL: z.string().default("http://localhost:3000"),

  // --- Cache & Queue ---
  CACHE_DRIVER: z.enum(["memory", "redis"]).default("memory"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  QUEUE_DRIVER: z.enum(["inline", "bullmq"]).default("inline"),

  // --- Storage ---
  STORAGE_DRIVER: z.enum(["local", "r2", "s3", "minio"]).default("local"),
  STORAGE_BUCKET: z.string().default("campusbaba-files"),
  STORAGE_LOCAL_DIR: z.string().default("./.storage"),
  STORAGE_PUBLIC_BASE_URL: z.string().default(""),
  STORAGE_SIGNED_URL_TTL: z.coerce.number().int().min(30).default(300),
  STORAGE_MAX_UPLOAD_MB: z.coerce.number().min(1).max(100).default(10),
  STORAGE_ALLOWED_MIME: z
    .string()
    .default(
      "image/jpeg,image/png,image/webp,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
    ),
  R2_ACCOUNT_ID: z.string().default(""),
  R2_ACCESS_KEY_ID: z.string().default(""),
  R2_SECRET_ACCESS_KEY: z.string().default(""),
  R2_BUCKET: z.string().default(""),
  R2_ENDPOINT: z.string().default(""),

  // --- SMS / Email / Payments ---
  SMS_DRIVER: z
    .enum(["console", "bulksmsbd", "alpha", "ssl_wireless"])
    .default("console"),
  SMS_API_KEY: z.string().default(""),
  SMS_SENDER_ID: z.string().default("CAMPUSBABA"),
  EMAIL_DRIVER: z.enum(["console", "smtp", "resend"]).default("console"),
  EMAIL_FROM: z.string().default("no-reply@campusbaba.com"),
  PAYMENT_DRIVERS: z.string().default("manual"),
  BKASH_APP_KEY: z.string().default(""),
  BKASH_APP_SECRET: z.string().default(""),
  NAGAD_MERCHANT_ID: z.string().default(""),
  SSLCOMMERZ_STORE_ID: z.string().default(""),
  SSLCOMMERZ_STORE_PASS: z.string().default(""),
  AAMARPAY_STORE_ID: z.string().default(""),
  AAMARPAY_SIGNATURE_KEY: z.string().default(""),
  BKASH_USERNAME: z.string().default(""),
  BKASH_PASSWORD: z.string().default(""),
  BKASH_BASE_URL: z.string().default("https://tokenized.sandbox.bka.sh/v1.2.0-beta"),
  SSLCOMMERZ_SANDBOX: z.enum(["true", "false"]).default("true"),
  RESEND_API_KEY: z.string().default(""),
  PDF_DRIVER: z.enum(["basic", "gotenberg"]).default("basic"),
  GOTENBERG_URL: z.string().default("http://localhost:3005"),
  // Run the in-process scheduler (invoices, fines, absence SMS, scheduled SMS, dunning). Enable on ONE instance only.
  JOBS_ENABLED: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),

  // --- Demo workspaces ---
  // Comma-separated tenant slugs whose data may be wiped and re-seeded with demo content.
  // Unset: "demo" outside production, none in production. Set to "" to disable everywhere.
  DEMO_TENANTS: z.string().optional(),
  // Reset the demo workspaces automatically every N hours (0 = only on demand).
  DEMO_AUTO_RESET_HOURS: z.coerce.number().int().min(0).max(720).default(0),

  // --- Feature Flags ---
  FEATURE_LIBRARY: z.enum(["true", "false"]).default("true"),
  FEATURE_TRANSPORT: z.enum(["true", "false"]).default("true"),
  FEATURE_HOSTEL: z.enum(["true", "false"]).default("true"),
  FEATURE_SMS: z.enum(["true", "false"]).default("true"),
  FEATURE_ONLINE_PAYMENTS: z.enum(["true", "false"]).default("true"),
  FEATURE_COACHING_BATCHES: z.enum(["true", "false"]).default("true"),

  // --- Observability ---
  SENTRY_DSN: z.string().default(""),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().default(""),
});

export type ParsedEnv = z.infer<typeof baseEnvSchema>;

/**
 * Validates environment variables. In production, enforces strict secret presence
 * (no silent fallback secrets, host-only tenant resolution, R2 credentials when r2 is selected).
 */
export const parseEnv = (
  rawEnv: Record<string, string | undefined> = process.env,
  exitOnError = true
): ParsedEnv => {
  try {
    const parsed = baseEnvSchema.parse(rawEnv);
    const missingProdVars: string[] = [];

    if (parsed.NODE_ENV === "production") {
      if (!rawEnv.JWT_SECRET && !rawEnv.JWT_ACCESS_SECRET) {
        missingProdVars.push("JWT_SECRET or JWT_ACCESS_SECRET (required in production)");
      }
      if (!rawEnv.JWT_REFRESH_SECRET) {
        missingProdVars.push("JWT_REFRESH_SECRET (required in production)");
      }
      if (!rawEnv.APP_ENCRYPTION_KEY || rawEnv.APP_ENCRYPTION_KEY.length < 32) {
        missingProdVars.push("APP_ENCRYPTION_KEY (min 32 chars required in production)");
      }
      if (!rawEnv.DATABASE_URL) {
        missingProdVars.push("DATABASE_URL (required in production)");
      }
      if (parsed.DB_DRIVER && parsed.DB_DRIVER !== "postgres") {
        missingProdVars.push("DB_DRIVER must be 'postgres' in production");
      }
      if (!rawEnv.PLATFORM_JWT_SECRET || rawEnv.PLATFORM_JWT_SECRET.length < 32) {
        missingProdVars.push("PLATFORM_JWT_SECRET (min 32 chars, must differ from tenant JWT secret)");
      } else if (
        rawEnv.PLATFORM_JWT_SECRET === rawEnv.JWT_ACCESS_SECRET ||
        rawEnv.PLATFORM_JWT_SECRET === rawEnv.JWT_SECRET
      ) {
        missingProdVars.push("PLATFORM_JWT_SECRET must differ from JWT_ACCESS_SECRET / JWT_SECRET");
      }
      const accessSecret = rawEnv.JWT_ACCESS_SECRET || rawEnv.JWT_SECRET || "";
      if (accessSecret && accessSecret.length < 32) {
        missingProdVars.push("JWT_ACCESS_SECRET/JWT_SECRET must be at least 32 chars");
      }
      if (parsed.EMAIL_DRIVER === "resend" && !parsed.RESEND_API_KEY) {
        missingProdVars.push("RESEND_API_KEY (required when EMAIL_DRIVER=resend)");
      }
      if (parsed.SMS_DRIVER === "console") {
        missingProdVars.push("SMS_DRIVER must be a real gateway (bulksmsbd | alpha | ssl_wireless) in production");
      }
      if (parsed.STORAGE_DRIVER === "r2") {
        if (!parsed.R2_ACCOUNT_ID) missingProdVars.push("R2_ACCOUNT_ID");
        if (!parsed.R2_ACCESS_KEY_ID) missingProdVars.push("R2_ACCESS_KEY_ID");
        if (!parsed.R2_SECRET_ACCESS_KEY) missingProdVars.push("R2_SECRET_ACCESS_KEY");
      }
      if (parsed.CACHE_DRIVER === "redis" && !rawEnv.REDIS_URL) {
        missingProdVars.push("REDIS_URL");
      }
    }

    if (missingProdVars.length > 0) {
      const msg = `Missing or invalid required production environment variables:\n  - ${missingProdVars.join("\n  - ")}`;
      throw new Error(msg);
    }

    // Force host-only tenant resolution in production unless explicitly overridden for staging tests
    if (parsed.NODE_ENV === "production" && !rawEnv.TENANT_RESOLUTION) {
      parsed.TENANT_RESOLUTION = "host";
    }

    return parsed;
  } catch (error: any) {
    if (exitOnError) {
      console.error("❌ Invalid environment variables:", error.message || error);
      process.exit(1);
    }
    throw error;
  }
};

export const env = parseEnv(process.env, process.env.NODE_ENV !== "test");
