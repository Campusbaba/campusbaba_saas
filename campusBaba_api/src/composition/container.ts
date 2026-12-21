import { AppConfig, config as defaultConfig } from "../config";
import {
  StoragePort,
  SmsPort,
  PaymentGatewayPort,
  CachePort,
  QueuePort,
  PdfPort,
  EmailPort,
  PushPort,
  ScanPort,
  ClockPort,
  IdGeneratorPort,
  AuditPort,
} from "../ports";
import { LocalFsStorageAdapter } from "../infrastructure/storage/local-fs.adapter";
import { S3CompatibleStorageAdapter } from "../infrastructure/storage/r2.adapter";
import { createSmsAdapter } from "../infrastructure/sms/sms.adapters";
import { createPdfAdapter } from "../infrastructure/pdf/pdf.adapters";
import { ResendEmailAdapter } from "../infrastructure/email/email.adapters";
import { BangladeshiPaymentGatewayAdapter } from "../infrastructure/payments/payment.adapters";
import { BkashTokenizedGatewayAdapter, SslCommerzGatewayAdapter } from "../infrastructure/payments/gateways";
import { ProviderResolver } from "../infrastructure/security/ProviderResolver";
import {
  MemoryCacheAdapter,
  InlineQueueAdapter,
  AppendOnlyAuditAdapter,
  SystemClockAdapter,
  UuidV7GeneratorAdapter,
  ConsoleEmailAdapter,
  ConsolePushAdapter,
  NoopScanAdapter,
} from "../infrastructure/system/system.adapters";
import { RlsTenantStore } from "../infrastructure/persistence/postgres/rlsTransaction";
import { PlatformSaasService } from "../application/services/PlatformSaasService";
import { InvitationAuthService } from "../application/services/InvitationAuthService";
import { FileStorageService } from "../application/services/FileStorageService";
import { BangladeshModulesService } from "../application/services/BangladeshModulesService";
import { GovernanceControlService } from "../application/services/GovernanceControlService";
import { BillingService } from "../application/services/BillingService";
import { DurabilityService } from "../application/services/DurabilityService";
import { PlatformAuthService } from "../application/services/PlatformAuthService";
import { PlatformApprovalService } from "../application/services/PlatformApprovalService";
import { createPersistence } from "../infrastructure/persistence/createPersistence";
import { superAdminDurableCollection } from "../masterModels/SuperAdmin";
import { globalNoticeDurableCollection } from "../masterModels/GlobalNotice";

export interface AppContainer {
  readonly config: AppConfig;
  readonly storage: StoragePort;
  readonly sms: SmsPort;
  readonly paymentGateways: ReadonlyMap<string, PaymentGatewayPort>;
  readonly providerResolver: ProviderResolver;
  readonly cache: CachePort;
  readonly queue: QueuePort;
  readonly pdf: PdfPort;
  readonly email: EmailPort;
  readonly push: PushPort;
  readonly scanner: ScanPort;
  readonly clock: ClockPort;
  readonly idGenerator: IdGeneratorPort;
  readonly audit: AuditPort;
  readonly rlsStore: RlsTenantStore;
  readonly platformSaas: PlatformSaasService;
  readonly invitationAuth: InvitationAuthService;
  readonly fileStorage: FileStorageService;
  readonly bdModules: BangladeshModulesService;
  readonly governance: GovernanceControlService;
  readonly billing: BillingService;
  readonly durability: DurabilityService;
  readonly platformAuth: PlatformAuthService;
  readonly approvals: PlatformApprovalService;
}

/**
 * Composition Root — The ONLY module in campusBaba_api that wires Ports to Concrete Adapters
 * and Application Use-Case Services based on the validated AppConfig.
 */
export function createContainer(cfg: AppConfig = defaultConfig): AppContainer {
  // 1. StoragePort selection (local | r2 | s3 | minio)
  let storage: StoragePort;
  if (cfg.storage.driver === "local") {
    storage = new LocalFsStorageAdapter({
      rootDir: cfg.storage.localDir,
      signingSecret: cfg.auth.accessSecret,
      defaultTtlSeconds: cfg.storage.signedUrlTtlSeconds,
    });
  } else {
    storage = new S3CompatibleStorageAdapter({
      driverName: cfg.storage.driver,
      endpoint:
        cfg.storage.r2.endpoint ||
        `https://${cfg.storage.r2.accountId || "demo"}.r2.cloudflarestorage.com`,
      bucket: cfg.storage.bucket,
      accessKeyId: cfg.storage.r2.accessKeyId || "demo-key",
      secretAccessKey: cfg.storage.r2.secretAccessKey || cfg.auth.accessSecret,
      defaultTtlSeconds: cfg.storage.signedUrlTtlSeconds,
    });
  }

  // 2. SmsPort selection (console | bulksmsbd | alpha | ssl_wireless) — real HTTP gateways
  const sms: SmsPort = createSmsAdapter(cfg.drivers.sms, {
    senderId: cfg.env.SMS_SENDER_ID || "CAMPUSBABA",
    apiKey: cfg.env.SMS_API_KEY,
    quiet: cfg.app.nodeEnv === "test",
  });

  // 3. PaymentGatewayPort instances.
  //    - manual: accountant-verified TrxID (always available)
  //    - bkash / sslcommerz: real gateways when merchant credentials are configured
  //    - anything else: simulated stand-in outside production only (never registered in production)
  const isProd = cfg.app.nodeEnv === "production";
  const paymentGatewayList: PaymentGatewayPort[] = [
    new BangladeshiPaymentGatewayAdapter({ gatewayCode: "manual", signingSecret: `${cfg.auth.accessSecret}:manual` }),
  ];
  const sslIpnUrl = `${cfg.publicUrls.api}/api/v1/public/payments/sslcommerz/ipn`;
  for (const code of cfg.drivers.payments) {
    if (code === "manual") continue;
    if (code === "bkash" && cfg.env.BKASH_APP_KEY && cfg.env.BKASH_USERNAME) {
      paymentGatewayList.push(
        new BkashTokenizedGatewayAdapter({
          baseUrl: cfg.env.BKASH_BASE_URL,
          appKey: cfg.env.BKASH_APP_KEY,
          appSecret: cfg.env.BKASH_APP_SECRET,
          username: cfg.env.BKASH_USERNAME,
          password: cfg.env.BKASH_PASSWORD,
        })
      );
    } else if (code === "sslcommerz" && cfg.env.SSLCOMMERZ_STORE_ID) {
      paymentGatewayList.push(
        new SslCommerzGatewayAdapter({
          storeId: cfg.env.SSLCOMMERZ_STORE_ID,
          storePassword: cfg.env.SSLCOMMERZ_STORE_PASS,
          sandbox: cfg.env.SSLCOMMERZ_SANDBOX === "true",
          ipnUrl: sslIpnUrl,
        })
      );
    } else if (!isProd && ["bkash", "nagad", "sslcommerz", "aamarpay"].includes(code)) {
      paymentGatewayList.push(
        new BangladeshiPaymentGatewayAdapter({
          gatewayCode: code as "bkash" | "nagad" | "sslcommerz" | "aamarpay",
          signingSecret: `${cfg.auth.accessSecret}:${code}`,
        })
      );
    }
  }
  const paymentGateways = new Map<string, PaymentGatewayPort>(
    paymentGatewayList.map((g) => [g.gatewayCode, g])
  );

  // 4. Per-Tenant ProviderResolver with AES-256-GCM envelope encryption
  const providerResolver = new ProviderResolver({
    encryptionKey: cfg.auth.encryptionKey,
    defaultSms: sms,
    defaultPaymentGateways: paymentGatewayList,
    gatewayDefaults: { bkashBaseUrl: cfg.env.BKASH_BASE_URL, sslcommerzIpnUrl: sslIpnUrl },
  });

  // 5. System Ports
  const cache = new MemoryCacheAdapter();
  const queue = new InlineQueueAdapter();
  const pdf = createPdfAdapter(cfg.drivers.pdf, cfg.integrations.gotenbergUrl);
  const email =
    cfg.drivers.email === "resend"
      ? new ResendEmailAdapter(cfg.integrations.resendApiKey, cfg.integrations.emailFrom)
      : new ConsoleEmailAdapter();
  const push = new ConsolePushAdapter();
  const scanner = new NoopScanAdapter();
  const clock = new SystemClockAdapter();
  const idGenerator = new UuidV7GeneratorAdapter();
  const audit = new AppendOnlyAuditAdapter();
  const rlsStore = new RlsTenantStore();

  // 6. Application Use-Case Services
  const platformSaas = new PlatformSaasService({
    audit,
    idGen: idGenerator,
    clock,
    storage,
    rlsStore,
  });

  const invitationAuth = new InvitationAuthService({
    accessSecret: cfg.auth.accessSecret,
    refreshSecret: cfg.auth.refreshSecret,
    accessTtl: cfg.auth.accessTtl,
    refreshTtl: cfg.auth.refreshTtl,
    rlsStore,
    idGen: idGenerator,
    clock,
    audit,
  });

  const fileStorage = new FileStorageService({
    storage,
    rlsStore,
    audit,
    idGen: idGenerator,
    scanner,
    maxUploadBytes: cfg.storage.maxUploadBytes,
    allowedMimeTypes: cfg.storage.allowedMimeTypes,
  });

  const bdModules = new BangladeshModulesService({
    rlsStore,
    providerResolver,
    pdf,
    audit,
    idGen: idGenerator,
  });

  const governance = new GovernanceControlService({
    audit,
    providerResolver,
    initialCorsOrigins: cfg.tenancy.corsAllowedOrigins,
    initialReservedSubdomains: cfg.tenancy.reservedSubdomains,
    initialAllowedMimes: cfg.storage.allowedMimeTypes,
    initialMaxUploadBytes: cfg.storage.maxUploadBytes,
  });

  const billing = new BillingService({ audit, idGen: idGenerator, clock, platformSaas });

  const platformAuth = new PlatformAuthService({
    audit,
    platformSecret: cfg.auth.platformSecret,
    encryptionKey: cfg.auth.encryptionKey,
    mfaRequired: () => cfg.app.nodeEnv === "production" || governance.getPlatformPolicy().requirePlatformMfa,
  });
  const approvals = new PlatformApprovalService({ audit });
  approvals.registerExecutor("tenant.purge", async (req, approverId) =>
    platformSaas.verifyAndPurgeTenant(req.targetId, approverId, {
      forceBypassRetentionWindow: req.payload.force === true,
    })
  );

  // 7. Durable persistence (PostgreSQL / Supabase with FORCE RLS)
  const durability = new DurabilityService({
    persistence: createPersistence(cfg.database),
    rlsStore,
    audit,
    listTenantKeys: () => platformSaas.listAllTenants().map((t) => t.subdomain),
  });
  durability.register(
    ...platformSaas.durableCollections(),
    ...billing.durableCollections(),
    ...governance.durableCollections(),
    ...invitationAuth.durableCollections(),
    ...providerResolver.durableCollections(),
    ...approvals.durableCollections(),
    superAdminDurableCollection,
    globalNoticeDurableCollection
  );

  return Object.freeze({
    config: cfg,
    storage,
    sms,
    paymentGateways,
    providerResolver,
    cache,
    queue,
    pdf,
    email,
    push,
    scanner,
    clock,
    idGenerator,
    audit,
    rlsStore,
    platformSaas,
    invitationAuth,
    fileStorage,
    bdModules,
    governance,
    billing,
    durability,
    platformAuth,
    approvals,
  });
}

export const container = createContainer(defaultConfig);
