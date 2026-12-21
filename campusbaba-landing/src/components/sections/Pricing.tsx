"use client";

import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useMemo, useState } from "react";
import clsx from "clsx";
import { AlertCircle, Check, Minus, Sparkles, Zap } from "lucide-react";
import { AnimatedNumber, Reveal, SectionHeading } from "@/components/ui/motion";
import { buttonClass } from "@/components/ui/Button";
import { formatNum, useLang } from "@/lib/i18n";
import {
  APP_URL, BILLING_MONTHS, cheapestPlan, fitsStudents, isPerStudent, monthlyCost,
  type FeatureFlag, type Plan,
} from "@/lib/plans";

type Mode = "per_student" | "fixed";

const STUDENT_STEPS = [10, 25, 50, 100, 150, 200, 300, 400, 500, 750, 1000, 1200, 1500, 2000, 3000, 4000, 5000];

export function Pricing({ plans, trialDays, live }: { plans: Plan[]; trialDays: number; live: boolean }) {
  const { t, lang } = useLang();
  const [mode, setMode] = useState<Mode>("per_student");
  const [months, setMonths] = useState<number>(1);
  const [stepIdx, setStepIdx] = useState(STUDENT_STEPS.indexOf(300));
  const [standardVariant, setStandardVariant] = useState<"prepaid" | "postpaid">("prepaid");
  const students = STUDENT_STEPS[stepIdx];

  const best = useMemo(() => cheapestPlan(plans, students), [plans, students]);
  const perStudentPlans = plans.filter(isPerStudent);
  // Prepaid and postpaid share one card with a switch.
  const fixedPlans = plans
    .filter((p) => !isPerStudent(p))
    .filter((p) => p.code !== (standardVariant === "prepaid" ? "postpaid" : "prepaid"))
    .sort((a, b) => a.priceBdt - b.priceBdt);
  const hasBothStandard = plans.some((p) => p.code === "prepaid") && plans.some((p) => p.code === "postpaid");
  const shown = mode === "per_student" ? perStudentPlans : fixedPlans;

  const bestIsOtherMode = best && (isPerStudent(best) ? "per_student" : "fixed") !== mode;
  const sliderPct = (stepIdx / (STUDENT_STEPS.length - 1)) * 100;

  return (
    <section id="pricing" className="relative py-24 md:py-28">
      <div className="container-x">
        <SectionHeading
          eyebrow={t("Simple, honest pricing", "সহজ, স্বচ্ছ মূল্য")}
          title={
            <>
              {t("Pay for what you use. ", "যতটুকু ব্যবহার, ততটুকু খরচ। ")}
              <span className="text-gradient">{t(`Free for ${trialDays} days.`, `${formatNum(trialDays, "bn")} দিন ফ্রি।`)}</span>
            </>
          }
          sub={t(
            "Choose a pay-per-student plan that grows with you, or a fixed monthly price. Every plan includes the free parent app.",
            "শিক্ষার্থী অনুযায়ী পেমেন্টের প্ল্যান নিন, অথবা নির্দিষ্ট মাসিক মূল্য। প্রতিটি প্ল্যানে অভিভাবক অ্যাপ ফ্রি।",
          )}
        />

        {/* -------- controls -------- */}
        <Reveal className="mx-auto mb-10 max-w-4xl rounded-[28px] border border-line bg-white p-5 shadow-[0_10px_40px_-25px_rgb(46_26_140/0.35)] md:p-7">
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <Label>{t("How do you want to pay?", "কীভাবে পেমেন্ট করতে চান?")}</Label>
              <Segmented
                id="mode"
                value={mode}
                onChange={(v) => setMode(v as Mode)}
                options={[
                  ["per_student", t("Per student", "প্রতি শিক্ষার্থী")],
                  ["fixed", t("Fixed monthly", "নির্দিষ্ট মাসিক")],
                ]}
              />
            </div>
            <div>
              <Label>{t("Billing period", "বিলিং সময়কাল")}</Label>
              <Segmented
                id="months"
                value={String(months)}
                onChange={(v) => setMonths(Number(v))}
                options={BILLING_MONTHS.map((m) => [String(m), m === 1 ? t("Monthly", "মাসিক") : t(`${m} months`, `${formatNum(m, "bn")} মাস`)])}
              />
            </div>
          </div>

          <div className="mt-6">
            <div className="mb-3 flex items-baseline justify-between">
              <Label className="mb-0">{t("How many students do you have?", "আপনার শিক্ষার্থী কতজন?")}</Label>
              <motion.b key={students} initial={{ scale: 1.25, color: "#ff5ca8" }} animate={{ scale: 1, color: "#7c5cff" }} className="text-2xl font-extrabold tabular-nums">
                {formatNum(students, lang)}
              </motion.b>
            </div>
            <input
              type="range"
              aria-label={t("Number of students", "শিক্ষার্থীর সংখ্যা")}
              min={0}
              max={STUDENT_STEPS.length - 1}
              value={stepIdx}
              onChange={(e) => setStepIdx(Number(e.target.value))}
              className="range"
              style={{ "--p": `${sliderPct}%` } as React.CSSProperties}
            />
          </div>

          <AnimatePresence mode="wait">
            {best && (
              <motion.div
                key={best.code}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-linear-to-r from-violet/10 via-pink/10 to-lime/15 px-4 py-3 text-[15px]"
              >
                <Sparkles size={18} className="text-violet" />
                <span>
                  {t("Best value for", "সবচেয়ে সাশ্রয়ী,")} {formatNum(students, lang)} {t("students:", "শিক্ষার্থীর জন্য:")}{" "}
                  <b>{lang === "bn" && best.nameBn ? best.nameBn : best.name}</b>{" "}
                  {t("at", "")} <b className="text-violet">৳{formatNum(monthlyCost(best, students), lang)}</b>
                  {t("/month", "/মাস")}
                </span>
                {bestIsOtherMode && (
                  <button onClick={() => setMode(isPerStudent(best) ? "per_student" : "fixed")} className="ml-auto rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-bold text-white transition hover:bg-violet">
                    {t("Show me", "দেখান")} →
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </Reveal>

        {/* -------- cards -------- */}
        <LayoutGroup>
          <motion.div layout className={clsx("grid gap-5", shown.length >= 4 ? "md:grid-cols-2 xl:grid-cols-4" : "md:grid-cols-3")}>
            <AnimatePresence mode="popLayout">
              {shown.map((plan, i) => (
                <PlanCard
                  key={plan.code === "postpaid" ? "prepaid" : plan.code}
                  index={i}
                  plan={plan}
                  students={students}
                  months={months}
                  isBest={best?.code === plan.code}
                  standardSwitch={
                    hasBothStandard && (plan.code === "prepaid" || plan.code === "postpaid") ? (
                      <Segmented
                        id="standard"
                        small
                        value={standardVariant}
                        onChange={(v) => setStandardVariant(v as "prepaid" | "postpaid")}
                        options={[
                          ["prepaid", t("Prepaid", "প্রিপেইড")],
                          ["postpaid", t("Postpaid", "পোস্টপেইড")],
                        ]}
                      />
                    ) : null
                  }
                />
              ))}
            </AnimatePresence>
          </motion.div>
        </LayoutGroup>

        <Reveal className="mt-10 flex flex-col items-center gap-2 text-center text-[15px] font-semibold text-muted">
          <p>
            {t(
              `Prices in BDT. Every plan starts with a ${trialDays}-day free trial. Pay every 1, 3, 6 or 12 months by bKash or bank transfer.`,
              `মূল্য টাকায়। প্রতিটি প্ল্যান ${formatNum(trialDays, "bn")} দিনের ফ্রি ট্রায়াল দিয়ে শুরু। ১, ৩, ৬ বা ১২ মাস পরপর বিকাশ বা ব্যাংকে পেমেন্ট।`,
            )}
          </p>
          {live && (
            <span className="inline-flex items-center gap-1.5 text-xs text-green-700">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-green-500" /> {t("Prices loaded live from CampusBaba", "মূল্য সরাসরি CampusBaba থেকে")}
            </span>
          )}
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

function Label({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={clsx("mb-2.5 text-sm font-bold text-ink-2", className)}>{children}</p>;
}

function Segmented({
  id,
  value,
  onChange,
  options,
  small,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
  small?: boolean;
}) {
  return (
    <div className={clsx("flex rounded-full bg-tint p-1", small && "w-fit")}>
      {options.map(([v, label]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          className={clsx(
            "relative flex-1 whitespace-nowrap rounded-full font-bold transition-colors",
            small ? "px-3 py-1 text-xs" : "px-2 py-2 text-[12.5px] sm:px-3 sm:text-[14px]",
            value === v ? "text-white" : "text-muted hover:text-ink",
          )}
        >
          {value === v && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-full bg-violet shadow-[0_6px_16px_-6px_rgb(124_92_255/0.8)]" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
          <span className="relative">{label}</span>
        </button>
      ))}
    </div>
  );
}

function PlanCard({
  plan,
  students,
  months,
  isBest,
  index,
  standardSwitch,
}: {
  plan: Plan;
  students: number;
  months: number;
  isBest: boolean;
  index: number;
  standardSwitch: React.ReactNode;
}) {
  const { t, lang } = useLang();
  const fits = fitsStudents(plan, students);
  const monthly = monthlyCost(plan, students);
  const total = monthly * months;
  const dark = isBest && fits;

  const unlimited = t("Unlimited", "আনলিমিটেড");
  const lim = (n?: number) => (n === undefined ? null : n === -1 ? unlimited : formatNum(n, lang));
  const limits: [string, string | null][] = [
    [t("Students", "শিক্ষার্থী"), lim(plan.maxStudents)],
    [t("Teachers", "শিক্ষক"), lim(plan.maxTeachers)],
    [t("Classes / batches", "শ্রেণি / ব্যাচ"), lim(plan.maxClasses)],
    [t("Admin users", "অ্যাডমিন"), lim(plan.maxAdmins)],
    [t("SMS credits included", "SMS ক্রেডিট"), lim(plan.includedSmsCredits)],
    [t("Storage", "স্টোরেজ"), plan.storageLimitMb ? (plan.storageLimitMb >= 1000 ? `${formatNum(plan.storageLimitMb / 1000, lang, plan.storageLimitMb % 1000 ? 1 : 0)} GB` : `${formatNum(plan.storageLimitMb, lang)} MB`) : null],
  ];
  const features: [FeatureFlag, string][] = [
    ["onlinePayments", t("bKash / Nagad payments", "বিকাশ / নগদ পেমেন্ট")],
    ["sms", t("Parent SMS", "অভিভাবক SMS")],
    ["coachingBatches", t("Coaching batches", "কোচিং ব্যাচ")],
    ["library", t("Library", "লাইব্রেরি")],
    ["transport", t("Transport", "পরিবহন")],
    ["hostel", t("Hostel", "হোস্টেল")],
  ];

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 30, scale: 0.96 }}
      animate={{ opacity: fits ? 1 : 0.55, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.94, y: -10 }}
      transition={{ type: "spring", stiffness: 260, damping: 28, delay: index * 0.05 }}
      whileHover={fits ? { y: -8 } : undefined}
      className={clsx(
        "relative flex flex-col rounded-[28px] p-7 transition-colors duration-500",
        dark ? "bg-ink text-white shadow-deep" : "border border-line bg-white",
      )}
    >
      <AnimatePresence>
        {dark && (
          <motion.span
            initial={{ opacity: 0, y: 8, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            className="absolute -top-3.5 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-lime px-3.5 py-1.5 text-[12.5px] font-extrabold text-ink"
          >
            <Zap size={13} fill="currentColor" /> {t("Best for you", "আপনার জন্য সেরা")}
          </motion.span>
        )}
      </AnimatePresence>

      <h3 className="text-xl font-extrabold leading-tight">{lang === "bn" && plan.nameBn ? plan.nameBn : plan.name}</h3>
      {standardSwitch && <div className="mt-3">{standardSwitch}</div>}

      <div className="mb-1 mt-5 flex items-baseline gap-1">
        <span className="text-2xl font-bold">৳</span>
        <AnimatedNumber value={isPerStudent(plan) ? plan.perStudentFeeBdt : plan.priceBdt} className="text-[46px] font-extrabold tracking-[-0.04em]" />
        <small className={clsx("font-semibold", dark ? "text-white/60" : "text-muted")}>
          {isPerStudent(plan) ? t("/student/mo", "/শিক্ষার্থী/মাস") : t("/month", "/মাস")}
        </small>
      </div>

      <div className={clsx("min-h-[44px] text-[13px] font-semibold", dark ? "text-lime" : "text-green-700")}>
        {fits ? (
          <>
            {isPerStudent(plan) && (
              <span className="block">
                ≈ ৳<AnimatedNumber value={monthly} />
                {t(`/month for ${formatNum(students)} students`, `/মাস, ${formatNum(students, "bn")} শিক্ষার্থীর জন্য`)}
              </span>
            )}
            {months > 1 && (
              <span className="block">
                ৳<AnimatedNumber value={total} /> {t(`billed every ${months} months`, `প্রতি ${formatNum(months, "bn")} মাসে`)}
              </span>
            )}
          </>
        ) : (
          <span className="flex items-center gap-1.5 text-amber-600">
            <AlertCircle size={14} /> {t(`Up to ${formatNum(plan.maxStudents)} students`, `সর্বোচ্চ ${formatNum(plan.maxStudents, "bn")} শিক্ষার্থী`)}
          </span>
        )}
      </div>

      <a
        href={`${APP_URL}/onboarding?plan=${plan.code}`}
        className={buttonClass(dark ? "lime" : "outline", "md", clsx("mt-4 w-full", !fits && "pointer-events-none"))}
        aria-disabled={!fits}
      >
        {t("Start free trial", "ফ্রি ট্রায়াল শুরু")}
      </a>

      <ul className={clsx("mt-6 grid gap-2 border-t pt-5 text-[14px]", dark ? "border-white/10" : "border-line")}>
        {limits.filter(([, v]) => v !== null).map(([k, v]) => (
          <li key={k} className="flex justify-between gap-3">
            <span className={dark ? "text-white/65" : "text-muted"}>{k}</span>
            <b>{v}</b>
          </li>
        ))}
      </ul>
      <ul className="mt-5 grid gap-2 text-[14px] font-medium">
        <li className="flex items-center gap-2.5">
          <Check size={16} strokeWidth={3} className={dark ? "text-lime" : "text-violet"} /> {t("Free parent app", "ফ্রি অভিভাবক অ্যাপ")}
        </li>
        {features.map(([flag, label]) => {
          const on = plan.featureFlags?.[flag];
          return (
            <li key={flag} className={clsx("flex items-center gap-2.5", !on && (dark ? "text-white/35" : "text-muted/60"))}>
              {on ? <Check size={16} strokeWidth={3} className={dark ? "text-lime" : "text-violet"} /> : <Minus size={16} />}
              {label}
            </li>
          );
        })}
      </ul>
    </motion.article>
  );
}
