import { DurableCollection } from "../../ports/PersistencePort";
import { mapCollection, singletonCollection } from "../../shared/durableMap";
import { AuditPort, ClockPort, IdGeneratorPort } from "../../ports";
import {
  PlatformSaasService,
  TenantLifecycleRecord,
} from "./PlatformSaasService";

/**
 * Billing & Subscription (manual BD payments: bKash / Nagad / Rocket / bank + QR).
 *
 * Lifecycle:  trialing --(trial ends)--> past_due --(payment approved)--> active
 *             active   --(period ends)--> past_due --(payment approved)--> active
 * Platform owners (RMS) control trial length, wallets, QR, banks and approvals.
 */

export type WalletProvider = "bkash" | "nagad" | "rocket";
export type WalletAccountType = "personal" | "merchant" | "agent";

export interface MobileWallet {
  id: string;
  provider: WalletProvider;
  number: string;
  accountType: WalletAccountType;
  label?: string;
  /** data:image/...;base64 QR code uploaded from RMS */
  qrImageDataUrl?: string;
  isActive: boolean;
}

export interface BankAccount {
  id: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  branch?: string;
  routingNumber?: string;
  isActive: boolean;
}

export interface PaymentSettings {
  wallets: MobileWallet[];
  banks: BankAccount[];
  instructions: string;
  trialDays: number;
  supportPhone?: string;
  supportEmail?: string;
  updatedAt: Date;
}

export type SubmissionStatus = "pending" | "approved" | "rejected";

export interface PaymentSubmission {
  id: string;
  tenantSlug: string;
  tenantName: string;
  planCode: string;
  months: number;
  amountBdt: number;
  expectedAmountBdt: number;
  method: string; // wallet id or bank id
  methodLabel: string;
  trxId: string;
  senderNumber?: string;
  note?: string;
  status: SubmissionStatus;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: Date;
  createdAt: Date;
}

export class BillingError extends Error {
  constructor(
    message: string,
    public readonly status = 400
  ) {
    super(message);
  }
}

const BD_MOBILE = /^01[3-9]\d{8}$/;
const QR_DATA_URL = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
const MAX_QR_CHARS = 2_000_000;
const ALLOWED_MONTHS = [1, 3, 6, 12];
const DAY_MS = 24 * 60 * 60 * 1000;

const DEFAULT_BKASH_QR_SVG = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 220" width="220" height="220">
    <rect width="220" height="220" rx="16" fill="#ffffff" stroke="#e11d48" stroke-width="6"/>
    <rect x="20" y="20" width="54" height="54" fill="#111827"/><rect x="28" y="28" width="38" height="38" fill="#fff"/><rect x="36" y="36" width="22" height="22" fill="#e11d48"/>
    <rect x="146" y="20" width="54" height="54" fill="#111827"/><rect x="154" y="28" width="38" height="38" fill="#fff"/><rect x="162" y="36" width="22" height="22" fill="#e11d48"/>
    <rect x="20" y="146" width="54" height="54" fill="#111827"/><rect x="28" y="154" width="38" height="38" fill="#fff"/><rect x="36" y="162" width="22" height="22" fill="#e11d48"/>
    <rect x="86" y="24" width="12" height="12" fill="#111827"/><rect x="110" y="24" width="16" height="12" fill="#111827"/>
    <rect x="86" y="48" width="24" height="12" fill="#111827"/><rect x="120" y="48" width="12" height="24" fill="#111827"/>
    <rect x="24" y="88" width="16" height="12" fill="#111827"/><rect x="52" y="88" width="16" height="16" fill="#111827"/>
    <rect x="84" y="84" width="52" height="52" rx="8" fill="#e11d48"/>
    <text x="110" y="115" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="14" fill="#ffffff">bKash</text>
    <rect x="150" y="88" width="18" height="12" fill="#111827"/><rect x="178" y="88" width="18" height="18" fill="#111827"/>
    <rect x="24" y="114" width="20" height="16" fill="#111827"/><rect x="150" y="116" width="22" height="14" fill="#111827"/>
    <rect x="88" y="150" width="16" height="16" fill="#111827"/><rect x="116" y="150" width="20" height="12" fill="#111827"/>
    <rect x="148" y="148" width="20" height="20" fill="#111827"/><rect x="176" y="148" width="20" height="12" fill="#111827"/>
    <rect x="88" y="178" width="24" height="16" fill="#111827"/><rect x="124" y="174" width="16" height="20" fill="#111827"/><rect x="154" y="176" width="42" height="18" fill="#e11d48"/>
  </svg>`,
  "utf8"
).toString("base64");

export type TrialAction = "extend" | "expire" | "restart" | "activate";

export class BillingService {
  private settings: PaymentSettings;
  private readonly submissions = new Map<string, PaymentSubmission>();

  constructor(
    private readonly deps: {
      audit: AuditPort;
      idGen: IdGeneratorPort;
      clock: ClockPort;
      platformSaas: PlatformSaasService;
    }
  ) {
    this.settings = {
      wallets: [
        {
          id: "wallet-bkash-primary",
          provider: "bkash",
          number: "01711223344",
          accountType: "merchant",
          label: "CampusBaba Official bKash Merchant",
          qrImageDataUrl: `data:image/svg+xml;base64,${DEFAULT_BKASH_QR_SVG}`,
          isActive: true,
        },
        {
          id: "wallet-nagad-primary",
          provider: "nagad",
          number: "01811223344",
          accountType: "merchant",
          label: "CampusBaba Official Nagad Merchant",
          isActive: true,
        },
      ],
      banks: [
        {
          id: "bank-city-primary",
          bankName: "City Bank PLC",
          accountName: "CampusBaba Technologies Ltd.",
          accountNumber: "1402938475601",
          branch: "Gulshan Avenue Branch, Dhaka",
          routingNumber: "225261729",
          isActive: true,
        },
      ],
      instructions:
        "Scan the bKash QR code or send the exact BDT amount to our bKash Merchant / Bank account, then submit your Transaction ID (TrxID) below. Your subscription activates immediately upon RMS verification.",
      trialDays: 7,
      supportPhone: "+880 1711-223344",
      supportEmail: "billing@campusbaba.com",
      updatedAt: deps.clock.now(),
    };
  }

  durableCollections(): DurableCollection[] {
    return [
      singletonCollection("billing.settings", () => this.settings, (v) => (this.settings = v as PaymentSettings)),
      mapCollection("billing.submissions", this.submissions),
    ];
  }

  // ─── Platform payment settings (managed from RMS) ────────────────────────

  getSettings(): PaymentSettings {
    return this.settings;
  }

  /** Tenant-safe view: active methods only. */
  getPublicPaymentInfo() {
    const s = this.settings;
    return {
      wallets: s.wallets.filter((w) => w.isActive),
      banks: s.banks.filter((b) => b.isActive),
      instructions: s.instructions,
      supportPhone: s.supportPhone,
      supportEmail: s.supportEmail,
      trialDays: s.trialDays,
    };
  }

  async updateSettings(
    patch: Partial<Omit<PaymentSettings, "updatedAt">>,
    actorId: string
  ): Promise<PaymentSettings> {
    const next: PaymentSettings = { ...this.settings };

    if (patch.wallets) next.wallets = patch.wallets.map((w) => this.normalizeWallet(w));
    if (patch.banks) next.banks = patch.banks.map((b) => this.normalizeBank(b));
    if (patch.instructions !== undefined)
      next.instructions = String(patch.instructions).slice(0, 1000);
    if (patch.supportPhone !== undefined)
      next.supportPhone = String(patch.supportPhone).trim().slice(0, 30) || undefined;
    if (patch.supportEmail !== undefined)
      next.supportEmail = String(patch.supportEmail).trim().slice(0, 120) || undefined;
    if (patch.trialDays !== undefined) {
      const days = Number(patch.trialDays);
      if (!Number.isInteger(days) || days < 0 || days > 90)
        throw new BillingError("trialDays must be a whole number between 0 and 90");
      next.trialDays = days;
    }

    next.updatedAt = this.deps.clock.now();
    this.settings = next;
    await this.deps.audit.record({
      actorUserId: actorId,
      action: "billing.settings_updated",
      entityType: "PaymentSettings",
      entityId: "platform",
      metadata: { sections: Object.keys(patch) },
    });
    return next;
  }

  private normalizeWallet(w: Partial<MobileWallet>): MobileWallet {
    const provider = w.provider as WalletProvider;
    if (!["bkash", "nagad", "rocket"].includes(provider))
      throw new BillingError("Wallet provider must be bkash, nagad or rocket");
    const number = String(w.number || "").replace(/[\s-]/g, "");
    if (!BD_MOBILE.test(number))
      throw new BillingError(`Invalid Bangladesh mobile number: ${w.number}`);
    const accountType = (w.accountType || "personal") as WalletAccountType;
    if (!["personal", "merchant", "agent"].includes(accountType))
      throw new BillingError("accountType must be personal, merchant or agent");
    const qr = w.qrImageDataUrl || undefined;
    if (qr && (qr.length > MAX_QR_CHARS || !QR_DATA_URL.test(qr)))
      throw new BillingError("QR must be a PNG/JPEG/WebP image under ~1.5MB");
    return {
      id: w.id || this.deps.idGen.newUuid(),
      provider,
      number,
      accountType,
      label: w.label ? String(w.label).slice(0, 60) : undefined,
      qrImageDataUrl: qr,
      isActive: w.isActive ?? true,
    };
  }

  private normalizeBank(b: Partial<BankAccount>): BankAccount {
    const bankName = String(b.bankName || "").trim();
    const accountName = String(b.accountName || "").trim();
    const accountNumber = String(b.accountNumber || "").trim();
    if (!bankName || !accountName || !accountNumber)
      throw new BillingError("Bank name, account name and account number are required");
    return {
      id: b.id || this.deps.idGen.newUuid(),
      bankName: bankName.slice(0, 100),
      accountName: accountName.slice(0, 120),
      accountNumber: accountNumber.slice(0, 40),
      branch: b.branch ? String(b.branch).slice(0, 100) : undefined,
      routingNumber: b.routingNumber ? String(b.routingNumber).slice(0, 20) : undefined,
      isActive: b.isActive ?? true,
    };
  }

  // ─── Subscription state ──────────────────────────────────────────────────

  /** Lazily expires trials / paid periods. Returns the (possibly updated) record. */
  evaluate(rec: TenantLifecycleRecord): TenantLifecycleRecord {
    const now = this.deps.clock.now().getTime();
    if (rec.subscriptionStatus === "trialing" && rec.trialEndsAt && rec.trialEndsAt.getTime() <= now) {
      rec.subscriptionStatus = "past_due";
    } else if (
      rec.subscriptionStatus === "active" &&
      rec.currentPeriodEnd &&
      rec.currentPeriodEnd.getTime() <= now
    ) {
      rec.subscriptionStatus = "past_due";
    }
    return rec;
  }

  getOverview(slug: string) {
    const rec = this.requireTenant(slug);
    this.evaluate(rec);
    const now = this.deps.clock.now().getTime();
    const endsAt =
      rec.subscriptionStatus === "trialing" ? rec.trialEndsAt : rec.currentPeriodEnd;
    const daysLeft = endsAt ? Math.ceil((endsAt.getTime() - now) / DAY_MS) : null;
    const counts = this.deps.platformSaas.getActiveCounts(rec.subdomain);
    return {
      tenant: { name: rec.name, subdomain: rec.subdomain },
      status: rec.subscriptionStatus,
      isExpired: rec.subscriptionStatus === "past_due",
      trialEndsAt: rec.trialEndsAt ?? null,
      currentPeriodEnd: rec.currentPeriodEnd ?? null,
      daysLeft: daysLeft === null ? null : Math.max(daysLeft, 0),
      currentPlanCode: rec.billingPlan,
      usage: counts,
      plans: this.deps.platformSaas.listPlans().map((p) => ({
        code: p.code,
        name: p.name,
        nameBn: p.nameBn,
        pricingModel: p.pricingModel,
        priceBdt: p.priceBdt,
        perStudentFeeBdt: p.perStudentFeeBdt,
        maxStudents: p.maxStudents,
        maxTeachers: p.maxTeachers,
        quote: Object.fromEntries(
          ALLOWED_MONTHS.map((m) => [m, this.quote(rec, p.code, m)])
        ),
      })),
      paymentInfo: this.getPublicPaymentInfo(),
      payments: this.listSubmissions({ tenantSlug: rec.subdomain }),
    };
  }

  /** Amount due for `months` of a plan (flat price, or per-student × current students). */
  quote(rec: TenantLifecycleRecord, planCode: string, months: number): number {
    const plan = this.deps.platformSaas.getPlanByCode(planCode);
    const students = Math.max(this.deps.platformSaas.getActiveCounts(rec.subdomain).students, 1);
    const monthly =
      plan.priceBdt > 0 ? plan.priceBdt : plan.perStudentFeeBdt * students;
    return Math.round(monthly * months * 100) / 100;
  }

  // ─── Payment submissions ─────────────────────────────────────────────────

  async submitPayment(
    slug: string,
    input: {
      planCode: string;
      months: number;
      amountBdt: number;
      method: string;
      trxId: string;
      senderNumber?: string;
      note?: string;
    },
    actorId: string
  ): Promise<PaymentSubmission> {
    const rec = this.requireTenant(slug);
    const months = Number(input.months);
    if (!ALLOWED_MONTHS.includes(months))
      throw new BillingError(`months must be one of ${ALLOWED_MONTHS.join(", ")}`);

    const plan = this.deps.platformSaas.listPlans().find((p) => p.code === input.planCode);
    if (!plan) throw new BillingError("Unknown or inactive plan");

    const amount = Number(input.amountBdt);
    if (!Number.isFinite(amount) || amount <= 0) throw new BillingError("Enter the amount you paid");

    const trxId = String(input.trxId || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{6,30}$/.test(trxId))
      throw new BillingError("Transaction ID must be 6-30 letters/numbers");
    const duplicate = [...this.submissions.values()].find(
      (s) => s.trxId === trxId && s.status !== "rejected"
    );
    if (duplicate) throw new BillingError("This Transaction ID was already submitted");

    const methodLabel = this.resolveMethodLabel(input.method);
    const sender = input.senderNumber ? String(input.senderNumber).replace(/[\s-]/g, "") : undefined;
    if (sender && !BD_MOBILE.test(sender)) throw new BillingError("Invalid sender mobile number");

    const submission: PaymentSubmission = {
      id: this.deps.idGen.newUuid(),
      tenantSlug: rec.subdomain,
      tenantName: rec.name,
      planCode: plan.code,
      months,
      amountBdt: amount,
      expectedAmountBdt: this.quote(rec, plan.code, months),
      method: input.method,
      methodLabel,
      trxId,
      senderNumber: sender,
      note: input.note ? String(input.note).slice(0, 300) : undefined,
      status: "pending",
      createdAt: this.deps.clock.now(),
    };
    this.submissions.set(submission.id, submission);
    await this.deps.audit.record({
      tenantId: rec.id,
      actorUserId: actorId,
      action: "billing.payment_submitted",
      entityType: "PaymentSubmission",
      entityId: submission.id,
      metadata: { trxId, amount, planCode: plan.code, months },
    });
    return submission;
  }

  private resolveMethodLabel(methodId: string): string {
    const wallet = this.settings.wallets.find((w) => w.id === methodId && w.isActive);
    if (wallet) return `${wallet.provider} ${wallet.number}`;
    const bank = this.settings.banks.find((b) => b.id === methodId && b.isActive);
    if (bank) return `${bank.bankName} ${bank.accountNumber}`;
    throw new BillingError("Choose one of the available payment methods");
  }

  listSubmissions(filter: { tenantSlug?: string; status?: SubmissionStatus } = {}) {
    return [...this.submissions.values()]
      .filter((s) => !filter.tenantSlug || s.tenantSlug === filter.tenantSlug)
      .filter((s) => !filter.status || s.status === filter.status)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async approve(id: string, actorId: string, reviewNote?: string): Promise<PaymentSubmission> {
    const sub = this.requirePending(id);
    const rec = this.requireTenant(sub.tenantSlug);
    const plan = this.deps.platformSaas.getPlanByCode(sub.planCode);
    const now = this.deps.clock.now();

    // Renewing early extends from the current end; otherwise start today.
    const base =
      rec.subscriptionStatus === "active" && rec.currentPeriodEnd && rec.currentPeriodEnd > now
        ? rec.currentPeriodEnd
        : now;

    if (rec.billingPlan !== plan.code) this.applyPlanLimits(rec, plan.code);
    rec.subscriptionStatus = "active";
    rec.trialEndsAt = rec.trialEndsAt;
    rec.currentPeriodEnd = new Date(base.getTime() + sub.months * 30 * DAY_MS);

    sub.status = "approved";
    sub.reviewedBy = actorId;
    sub.reviewedAt = now;
    sub.reviewNote = reviewNote?.slice(0, 300);
    await this.deps.audit.record({
      tenantId: rec.id,
      actorUserId: actorId,
      action: "billing.payment_approved",
      entityType: "PaymentSubmission",
      entityId: sub.id,
      metadata: { trxId: sub.trxId, periodEnd: rec.currentPeriodEnd },
    });
    return sub;
  }

  async reject(id: string, actorId: string, reviewNote?: string): Promise<PaymentSubmission> {
    const sub = this.requirePending(id);
    sub.status = "rejected";
    sub.reviewedBy = actorId;
    sub.reviewedAt = this.deps.clock.now();
    sub.reviewNote = reviewNote?.slice(0, 300);
    await this.deps.audit.record({
      actorUserId: actorId,
      action: "billing.payment_rejected",
      entityType: "PaymentSubmission",
      entityId: sub.id,
      metadata: { trxId: sub.trxId, reviewNote: sub.reviewNote },
    });
    return sub;
  }

  // ─── Trial controls (RMS) ────────────────────────────────────────────────

  async controlTrial(
    slug: string,
    action: TrialAction,
    days: number | undefined,
    actorId: string
  ): Promise<TenantLifecycleRecord> {
    const rec = this.requireTenant(slug);
    const now = this.deps.clock.now();

    switch (action) {
      case "extend": {
        const n = Number(days);
        if (!Number.isInteger(n) || n < 1 || n > 365)
          throw new BillingError("days must be between 1 and 365");
        const from = rec.trialEndsAt && rec.trialEndsAt > now ? rec.trialEndsAt : now;
        rec.trialEndsAt = new Date(from.getTime() + n * DAY_MS);
        rec.subscriptionStatus = "trialing";
        break;
      }
      case "restart":
        rec.trialEndsAt = new Date(now.getTime() + this.settings.trialDays * DAY_MS);
        rec.subscriptionStatus = "trialing";
        break;
      case "expire":
        rec.trialEndsAt = now;
        rec.subscriptionStatus = "past_due";
        break;
      case "activate": {
        const n = Number(days ?? 30);
        if (!Number.isInteger(n) || n < 1 || n > 3650)
          throw new BillingError("days must be between 1 and 3650");
        rec.subscriptionStatus = "active";
        rec.currentPeriodEnd = new Date(now.getTime() + n * DAY_MS);
        break;
      }
      default:
        throw new BillingError("action must be extend, expire, restart or activate");
    }

    await this.deps.audit.record({
      tenantId: rec.id,
      actorUserId: actorId,
      action: `billing.trial_${action}`,
      entityType: "Tenant",
      entityId: rec.id,
      metadata: { days, trialEndsAt: rec.trialEndsAt, currentPeriodEnd: rec.currentPeriodEnd },
    });
    return rec;
  }

  // ─── helpers ─────────────────────────────────────────────────────────────

  private applyPlanLimits(rec: TenantLifecycleRecord, planCode: string) {
    const p = this.deps.platformSaas.getPlanByCode(planCode);
    Object.assign(rec, {
      billingPlan: p.code,
      maxStudents: p.maxStudents,
      maxGuardians: p.maxGuardians,
      maxTeachers: p.maxTeachers,
      maxClasses: p.maxClasses,
      maxAdmins: p.maxAdmins,
      perStudentFeeBdt: p.perStudentFeeBdt,
      orgStudentShareBdt: p.orgStudentShareBdt,
      platformStudentShareBdt: p.platformStudentShareBdt,
      storageLimitMb: p.storageLimitMb,
    });
  }

  private requireTenant(slug: string): TenantLifecycleRecord {
    const rec = this.deps.platformSaas.getTenant(slug);
    if (!rec) throw new BillingError("Organization not found", 404);
    return rec;
  }

  private requirePending(id: string): PaymentSubmission {
    const sub = this.submissions.get(id);
    if (!sub) throw new BillingError("Payment not found", 404);
    if (sub.status !== "pending") throw new BillingError(`Payment already ${sub.status}`, 409);
    return sub;
  }
}
