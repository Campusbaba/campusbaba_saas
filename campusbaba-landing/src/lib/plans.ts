/**
 * SaaS plans shown on the landing page.
 *
 * The page fetches the live list from the API (GET /public/plans) at build time and
 * revalidates hourly. If the API can't be reached, it falls back to these defaults,
 * which mirror DEFAULT_SAAS_PLANS in
 * campusBaba_api/src/application/services/PlatformSaasService.ts — keep them in sync.
 */

export type PricingModel = "per_student" | "flat_monthly" | "hybrid";

export interface Plan {
  code: string;
  name: string;
  nameBn?: string;
  pricingModel: PricingModel;
  priceBdt: number; // flat monthly price; 0 = charged per student
  perStudentFeeBdt: number;
  maxStudents: number; // -1 = unlimited
  maxTeachers: number; // -1 = unlimited
  featureFlags?: Partial<Record<FeatureFlag, boolean>>;
  // Not in the public API response; only known from the defaults below.
  maxClasses?: number;
  maxAdmins?: number;
  includedSmsCredits?: number;
  storageLimitMb?: number;
}

export type FeatureFlag = "library" | "transport" | "hostel" | "sms" | "onlinePayments" | "coachingBatches";

export interface PlansPayload {
  plans: Plan[];
  trialDays: number;
  live: boolean;
}

/** Billing periods the API accepts (BillingService.ALLOWED_MONTHS). No multi-month discount. */
export const BILLING_MONTHS = [1, 3, 6, 12] as const;

const all = { library: true, transport: true, hostel: true, sms: true, onlinePayments: true, coachingBatches: true };

export const DEFAULT_PLANS: Plan[] = [
  {
    code: "individual_tutor", name: "Individual Tutor Plan", nameBn: "একক টিউটর প্ল্যান",
    pricingModel: "per_student", priceBdt: 0, perStudentFeeBdt: 15, maxStudents: -1, maxTeachers: 1,
    maxClasses: 20, maxAdmins: 1, includedSmsCredits: 500, storageLimitMb: 500,
    featureFlags: { library: false, transport: false, hostel: false, sms: true, onlinePayments: true, coachingBatches: true },
  },
  {
    code: "sme_coaching", name: "SME Plan (Coaching Centers)", nameBn: "এসএমই কোচিং প্ল্যান",
    pricingModel: "per_student", priceBdt: 0, perStudentFeeBdt: 15, maxStudents: -1, maxTeachers: 10,
    maxClasses: 60, maxAdmins: 5, includedSmsCredits: 2500, storageLimitMb: 2000,
    featureFlags: { library: false, transport: false, hostel: false, sms: true, onlinePayments: true, coachingBatches: true },
  },
  {
    code: "campus_connect", name: "Campus Connect Plan (Schools & Colleges)", nameBn: "ক্যাম্পাস কানেক্ট স্কুল প্ল্যান",
    pricingModel: "per_student", priceBdt: 0, perStudentFeeBdt: 15, maxStudents: -1, maxTeachers: 100,
    maxClasses: 150, maxAdmins: 15, includedSmsCredits: 10000, storageLimitMb: 5000, featureFlags: all,
  },
  {
    code: "starter", name: "Starter School Plan", nameBn: "প্রারম্ভিক স্কুল প্ল্যান",
    pricingModel: "hybrid", priceBdt: 2500, perStudentFeeBdt: 15, maxStudents: 150, maxTeachers: 15,
    maxClasses: 20, maxAdmins: 3, includedSmsCredits: 500, storageLimitMb: 250,
    featureFlags: { library: false, transport: false, hostel: false, sms: true, onlinePayments: true, coachingBatches: false },
  },
  {
    code: "prepaid", name: "Standard Prepaid Plan", nameBn: "স্ট্যান্ডার্ড প্রিপেইড প্ল্যান",
    pricingModel: "hybrid", priceBdt: 4500, perStudentFeeBdt: 15, maxStudents: 500, maxTeachers: 40,
    maxClasses: 50, maxAdmins: 5, includedSmsCredits: 2000, storageLimitMb: 1000,
    featureFlags: { library: true, transport: true, hostel: false, sms: true, onlinePayments: true, coachingBatches: true },
  },
  {
    code: "postpaid", name: "Standard Postpaid Plan", nameBn: "স্ট্যান্ডার্ড পোস্টপেইড প্ল্যান",
    pricingModel: "hybrid", priceBdt: 5000, perStudentFeeBdt: 15, maxStudents: 500, maxTeachers: 40,
    maxClasses: 50, maxAdmins: 5, includedSmsCredits: 1500, storageLimitMb: 1000, featureFlags: all,
  },
  {
    code: "coaching_pro", name: "Coaching & Batch Pro", nameBn: "কোচিং ও ব্যাচ প্রো",
    pricingModel: "hybrid", priceBdt: 6500, perStudentFeeBdt: 15, maxStudents: 1200, maxTeachers: 30,
    maxClasses: 80, maxAdmins: 5, includedSmsCredits: 5000, storageLimitMb: 1500,
    featureFlags: { library: false, transport: false, hostel: false, sms: true, onlinePayments: true, coachingBatches: true },
  },
  {
    code: "enterprise", name: "Enterprise Campus Suite", nameBn: "এন্টারপ্রাইজ ক্যাম্পাস স্যুট",
    pricingModel: "hybrid", priceBdt: 15000, perStudentFeeBdt: 15, maxStudents: 5000, maxTeachers: 250,
    maxClasses: 300, maxAdmins: 20, includedSmsCredits: 15000, storageLimitMb: 5000, featureFlags: all,
  },
];

export const DEFAULT_TRIAL_DAYS = 7;

/** Monthly charge, matching BillingService.quote(): flat price, or per-student × students. */
export function monthlyCost(plan: Plan, students: number): number {
  return plan.priceBdt > 0 ? plan.priceBdt : plan.perStudentFeeBdt * Math.max(students, 1);
}

export function fitsStudents(plan: Plan, students: number): boolean {
  return plan.maxStudents === -1 || students <= plan.maxStudents;
}

const capacity = (n: number) => (n === -1 ? Infinity : n);

/**
 * Cheapest plan that can hold this many students. When prices tie (common, since
 * every per-student plan costs the same), prefer the plan with more teachers/classes.
 */
export function cheapestPlan(plans: Plan[], students: number): Plan | undefined {
  return plans
    .filter((p) => fitsStudents(p, students))
    .sort(
      (a, b) =>
        monthlyCost(a, students) - monthlyCost(b, students) ||
        capacity(b.maxTeachers) - capacity(a.maxTeachers) ||
        capacity(b.maxClasses ?? 0) - capacity(a.maxClasses ?? 0),
    )[0];
}

export const isPerStudent = (p: Plan) => p.priceBdt === 0;

export async function getPlans(): Promise<PlansPayload> {
  const base = process.env.CAMPUSBABA_API_URL ?? "https://campusbaba-saas.onrender.com/api/v1";
  try {
    const res = await fetch(`${base}/public/plans`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const livePlans: Plan[] | undefined = json?.data?.plans;
    if (!Array.isArray(livePlans) || livePlans.length === 0) throw new Error("no plans");
    // Merge in the extra limits that only the defaults know about.
    const plans = livePlans.map((p) => ({ ...DEFAULT_PLANS.find((d) => d.code === p.code), ...p }));
    return { plans, trialDays: Number(json.data.trialDays ?? DEFAULT_TRIAL_DAYS), live: true };
  } catch {
    return { plans: DEFAULT_PLANS, trialDays: DEFAULT_TRIAL_DAYS, live: false };
  }
}

export const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://demo.campusbaba.com";
export const DEMO_URL = "https://demo.campusbaba.com/login";
