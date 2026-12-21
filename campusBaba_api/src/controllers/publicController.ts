import { Request, Response } from "express";
import { container } from "../composition/container";
import { RlsTenantStore } from "../infrastructure/persistence/postgres/rlsTransaction";
import { createTenantAdmin } from "./orgAdminHelper";
import { issuePlatformOtp, consumePlatformOtp, verifyTurnstile, OTP_TTL_MINUTES } from "../application/modules/otp";
import { normalizeBdMsisdn } from "../domain/sms/BtrcSmsPolicy";

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INSTITUTION_TYPES = [
  "school",
  "college",
  "madrasa_alia",
  "madrasa_qawmi",
  "coaching",
  "english_medium",
] as const;
const FEATURE_KEYS = [
  "library",
  "transport",
  "hostel",
  "sms",
  "onlinePayments",
  "coachingBatches",
  "gpa5Grading",
  "madrasaTrack",
] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

const fail = (res: Response, status: number, message: string) =>
  res.status(status).json({ success: false, message });

function slugAvailability(slug: string): { available: boolean; reason?: string } {
  if (!SLUG_RE.test(slug))
    return { available: false, reason: "Use 3-30 lowercase letters, numbers or hyphens" };
  if (container.config.tenancy.reservedSubdomains.has(slug))
    return { available: false, reason: "This address is reserved" };
  if (container.platformSaas.getTenant(slug))
    return { available: false, reason: "This address is already taken" };
  return { available: true };
}

/** GET /public/plans — plans + trial length for the signup stepper. */
export const getPublicPlans = async (_req: Request, res: Response) => {
  const plans = container.platformSaas.listPlans().map((p) => ({
    code: p.code,
    name: p.name,
    nameBn: p.nameBn,
    pricingModel: p.pricingModel,
    priceBdt: p.priceBdt,
    perStudentFeeBdt: p.perStudentFeeBdt,
    maxStudents: p.maxStudents,
    maxTeachers: p.maxTeachers,
    featureFlags: p.featureFlags,
  }));
  res.json({
    success: true,
    data: {
      plans,
      trialDays: container.billing.getSettings().trialDays,
      baseDomain: container.config.app.baseDomain,
      // What the signup form must collect (no secrets exposed).
      signupRequiresOtp: container.config.auth.signupRequireOtp,
      humanVerificationRequired: !!container.config.auth.turnstileSecret,
    },
  });
};

/** GET /public/check-subdomain/:slug */
export const checkSubdomain = async (req: Request, res: Response) => {
  const slug = String(req.params.slug || "").toLowerCase().trim();
  res.json({ success: true, data: { slug, ...slugAvailability(slug) } });
};

/** GET /public/tenant/:slug — basic public info for login page tenant switcher */
export const getPublicTenantInfo = async (req: Request, res: Response) => {
  const slug = String(req.params.slug || "").toLowerCase().trim();
  const rec = container.platformSaas.getTenant(slug);
  if (!rec) return fail(res, 404, "Organization not found");
  container.billing.evaluate(rec);
  res.json({
    success: true,
    data: {
      name: rec.name,
      subdomain: rec.subdomain,
      institutionType: rec.institutionType,
      subscriptionStatus: rec.subscriptionStatus,
      trialEndsAt: rec.trialEndsAt ?? null,
      billingPlan: rec.billingPlan,
    },
  });
};

/**
 * POST /public/signup — self-service organization creation (stepper).
 * Creates a tenant in `trialing` state, its Org SuperAdmin (Master), and applies
 * the institution settings chosen during onboarding.
 */
/**
 * POST /public/signup/send-otp { phone, turnstileToken } — verifies the owner's mobile before a
 * trial tenant is created (anti-abuse). Answers identically whether or not the number is new.
 */
export const sendSignupOtp = async (req: Request, res: Response) => {
  if (!(await verifyTurnstile(req.body?.turnstileToken, req.ip))) {
    return fail(res, 400, "Please complete the human verification");
  }
  const msisdn = normalizeBdMsisdn(req.body?.phone);
  if (!msisdn) return fail(res, 400, "Enter a valid Bangladeshi mobile number (01XXXXXXXXX)");
  const code = await issuePlatformOtp("signup", msisdn);
  try {
    await container.sms.send(msisdn, `${code} is your CampusBaba sign-up code. It expires in ${OTP_TTL_MINUTES} minutes.`);
  } catch {
    return fail(res, 502, "Could not send the SMS right now. Please try again.");
  }
  res.json({ success: true, message: `Verification code sent. It expires in ${OTP_TTL_MINUTES} minutes.` });
};

export const signupOrganization = async (req: Request, res: Response) => {
  const { account = {}, organization = {}, planCode, settings = {} } = req.body || {};

  if (!(await verifyTurnstile(req.body?.turnstileToken, req.ip))) {
    return fail(res, 400, "Please complete the human verification");
  }
  if (container.config.auth.signupRequireOtp) {
    const msisdn = normalizeBdMsisdn(account.phone);
    if (!msisdn) return fail(res, 400, "A valid mobile number is required");
    try {
      await consumePlatformOtp("signup", msisdn, String(account.otp || ""));
    } catch (e: any) {
      return fail(res, 400, e.message);
    }
  }

  const email = String(account.email || "").toLowerCase().trim();
  const password = String(account.password || "");
  const fullName = String(account.fullName || "").trim();
  if (!fullName) return fail(res, 400, "Your full name is required");
  if (!EMAIL_RE.test(email)) return fail(res, 400, "Enter a valid email address");
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password))
    return fail(res, 400, "Password must be at least 8 characters with letters and numbers");

  const name = String(organization.name || "").trim();
  if (name.length < 3) return fail(res, 400, "Organization name is required");
  const institutionType = String(organization.institutionType || "school");
  if (!(INSTITUTION_TYPES as readonly string[]).includes(institutionType))
    return fail(res, 400, "Invalid institution type");

  const slug = String(organization.subdomain || "").toLowerCase().trim();
  const availability = slugAvailability(slug);
  if (!availability.available) return fail(res, 400, availability.reason || "Address unavailable");

  const plan = container.platformSaas.listPlans().find((p) => p.code === planCode);
  if (!plan) return fail(res, 400, "Please choose a plan");

  const billingSettings = container.billing.getSettings();
  const trialEndsAt = new Date(container.clock.now().getTime() + billingSettings.trialDays * DAY_MS);

  const profile = {
    shortName: organization.shortName ? String(organization.shortName).slice(0, 40) : undefined,
    eiin: organization.eiin ? String(organization.eiin).slice(0, 20) : undefined,
    address: organization.address ? String(organization.address).slice(0, 250) : undefined,
    phone: organization.phone ? String(organization.phone).slice(0, 30) : undefined,
    academicYearStartMonth: Number(settings.academicYearStartMonth) || 1,
    weekendDays: Array.isArray(settings.weekendDays) ? settings.weekendDays.slice(0, 7) : ["friday", "saturday"],
    language: settings.language === "bn" ? "bn" : "en",
    currency: "BDT",
  };

  const tenant = container.platformSaas.registerTenantRecord({
    name,
    subdomain: slug,
    billingPlan: plan.code,
    institutionType: institutionType as (typeof INSTITUTION_TYPES)[number],
    subscriptionStatus: billingSettings.trialDays > 0 ? "trialing" : "past_due",
    trialEndsAt,
    profile,
  });

  const [firstName, ...rest] = fullName.split(/\s+/);
  try {
    await RlsTenantStore.runWithTenantContext({ tenantId: slug, tenantSlug: slug }, () =>
      createTenantAdmin({
        firstName,
        lastName: rest.join(" ") || "Master",
        email,
        password,
        role: "superadmin",
        position: "Organization SuperAdmin",
        department: "Administration",
      })
    );
  } catch (err: any) {
    return fail(res, 400, err?.message || "Could not create the administrator account");
  }

  // Apply feature selection / grading chosen in the stepper.
  const featureFlags: Record<string, boolean> = {};
  for (const key of FEATURE_KEYS) {
    if (typeof settings.features?.[key] === "boolean") featureFlags[key] = settings.features[key];
  }
  const gradingScheme =
    settings.gradingScheme === "percentage"
      ? { name: "Percentage Marks", maxGpa: 100 }
      : undefined;
  await container.governance.updateTenantGovernance(
    slug,
    { featureFlags, ...(gradingScheme ? { gradingScheme } : {}) },
    "self-signup"
  );

  await container.audit.record({
    tenantId: tenant.id,
    actorUserId: "self-signup",
    action: "tenant.self_signup",
    entityType: "Tenant",
    entityId: tenant.id,
    ipAddress: req.ip || null,
    metadata: { subdomain: slug, planCode: plan.code, email },
  });

  res.status(201).json({
    success: true,
    message: `Your ${billingSettings.trialDays}-day free trial has started`,
    data: {
      subdomain: slug,
      loginUrl: `https://${slug}.${container.config.app.baseDomain}/login`,
      trialEndsAt,
      trialDays: billingSettings.trialDays,
    },
  });
};
