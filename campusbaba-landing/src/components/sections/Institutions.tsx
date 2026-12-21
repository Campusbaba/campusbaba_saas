"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import clsx from "clsx";
import { ArrowRight, Check } from "lucide-react";
import { SectionHeading, Reveal } from "@/components/ui/motion";
import { formatNum, useLang } from "@/lib/i18n";
import { isPerStudent, type Plan } from "@/lib/plans";

type InstType = "school" | "college" | "madrasa_alia" | "madrasa_qawmi" | "coaching" | "english_medium";

// Same preset mapping the sign-up flow uses (campusBaba_ui/src/app/onboarding/page.tsx).
const PRESET_PLAN: Record<InstType, string> = {
  school: "campus_connect",
  college: "campus_connect",
  madrasa_alia: "campus_connect",
  madrasa_qawmi: "sme_coaching",
  coaching: "sme_coaching",
  english_medium: "campus_connect",
};

export function Institutions({ plans }: { plans: Plan[] }) {
  const { t, lang } = useLang();
  const [type, setType] = useState<InstType>("school");

  const data: Record<InstType, { emoji: string; label: string; headline: string; points: string[] }> = {
    school: {
      emoji: "🏫", label: t("School", "স্কুল"),
      headline: t("From class one to SSC, every register in one place.", "প্রথম শ্রেণি থেকে এসএসসি, সব খাতা এক জায়গায়।"),
      points: [t("Class, section and shift management", "শ্রেণি, শাখা ও শিফট ব্যবস্থাপনা"), t("Monthly tuition with bKash reminders", "বিকাশ রিমাইন্ডারসহ মাসিক বেতন"), t("Half-yearly & annual results with report cards", "অর্ধবার্ষিক ও বার্ষিক ফলাফল, রিপোর্ট কার্ডসহ"), t("Transport, library and hostel modules", "পরিবহন, লাইব্রেরি ও হোস্টেল মডিউল")],
    },
    college: {
      emoji: "🎓", label: t("College", "কলেজ"),
      headline: t("HSC and degree programs, departments and all.", "এইচএসসি ও ডিগ্রি প্রোগ্রাম, বিভাগসহ।"),
      points: [t("Departments, groups and courses", "বিভাগ, গ্রুপ ও কোর্স"), t("Session-wise admission and fees", "সেশনভিত্তিক ভর্তি ও ফি"), t("Subject-wise marks and GPA", "বিষয়ভিত্তিক নম্বর ও GPA"), t("Staff HR and payroll", "স্টাফ এইচআর ও বেতন")],
    },
    madrasa_alia: {
      emoji: "🕌", label: t("Alia Madrasa", "আলিয়া মাদ্রাসা"),
      headline: t("Dakhil and Alim, with Bangla and Arabic subjects.", "দাখিল ও আলিম, বাংলা ও আরবি বিষয়সহ।"),
      points: [t("Dakhil / Alim class structure", "দাখিল / আলিম শ্রেণি কাঠামো"), t("Fully Bangla interface", "সম্পূর্ণ বাংলা ইন্টারফেস"), t("Hostel and boarding fees", "হোস্টেল ও আবাসিক ফি"), t("Guardian SMS in Bangla", "বাংলায় অভিভাবক SMS")],
    },
    madrasa_qawmi: {
      emoji: "📖", label: t("Qawmi / Hifz", "কওমি / হিফজ"),
      headline: t("Simple tools for Hifz and Qawmi institutions.", "হিফজ ও কওমি প্রতিষ্ঠানের জন্য সহজ টুল।"),
      points: [t("Halaqa / batch-based groups", "হালাকা / ব্যাচভিত্তিক গ্রুপ"), t("Daily attendance and progress", "দৈনিক হাজিরা ও অগ্রগতি"), t("Donations and monthly fees", "অনুদান ও মাসিক ফি"), t("Works well on basic phones", "সাধারণ ফোনেও ভালো চলে")],
    },
    coaching: {
      emoji: "📚", label: t("Coaching Center", "কোচিং সেন্টার"),
      headline: t("Batches, courses and branches without the spreadsheet mess.", "এক্সেলের ঝামেলা ছাড়াই ব্যাচ, কোর্স ও শাখা।"),
      points: [t("Batch and course management", "ব্যাচ ও কোর্স ব্যবস্থাপনা"), t("Monthly or course-based fees", "মাসিক বা কোর্সভিত্তিক ফি"), t("Online MCQ model tests", "অনলাইন MCQ মডেল টেস্ট"), t("Pay only for active students", "শুধু সক্রিয় শিক্ষার্থীর জন্য পেমেন্ট")],
    },
    english_medium: {
      emoji: "🌐", label: t("English Medium", "ইংলিশ মিডিয়াম"),
      headline: t("O & A Level ready, with an English-first interface.", "ও ও এ লেভেলের উপযোগী, ইংরেজি ইন্টারফেস।"),
      points: [t("Custom grading (A*–U, percentages)", "নিজস্ব গ্রেডিং (A*–U, শতাংশ)"), t("Term-based reports", "টার্মভিত্তিক রিপোর্ট"), t("Parent portal for every family", "প্রতিটি পরিবারের জন্য প্যারেন্ট পোর্টাল"), t("Card and MFS payments", "কার্ড ও MFS পেমেন্ট")],
    },
  };

  const d = data[type];
  const plan = plans.find((p) => p.code === PRESET_PLAN[type]);

  return (
    <section id="institutions" className="relative bg-linear-to-b from-paper via-tint to-paper py-24 md:py-28">
      <div className="container-x">
        <SectionHeading
          eyebrow={t("Made for your institution", "আপনার প্রতিষ্ঠানের জন্য")}
          title={
            <>
              {t("Pick your type. ", "ধরন বেছে নিন। ")}
              <span className="text-gradient">{t("We'll set it up for you.", "বাকিটা আমরা সাজিয়ে দেব।")}</span>
            </>
          }
        />

        <Reveal className="grid gap-6 lg:grid-cols-[320px_1fr]">
          <div className="no-scrollbar flex gap-2 overflow-x-auto lg:flex-col">
            {(Object.keys(data) as InstType[]).map((k) => (
              <button
                key={k}
                onClick={() => setType(k)}
                className={clsx(
                  "relative flex shrink-0 items-center gap-3 rounded-2xl px-4 py-3.5 text-left font-bold transition-colors",
                  type === k ? "text-white" : "bg-white text-ink-2 hover:bg-white/70",
                )}
              >
                {type === k && <motion.span layoutId="inst-pill" className="absolute inset-0 rounded-2xl bg-ink" transition={{ type: "spring", stiffness: 380, damping: 32 }} />}
                <span className="relative text-2xl">{data[k].emoji}</span>
                <span className="relative">{data[k].label}</span>
                {type === k && <ArrowRight size={16} className="relative ml-auto hidden lg:block" />}
              </button>
            ))}
          </div>

          <div className="relative min-h-[360px] overflow-hidden rounded-[32px] border border-line bg-white p-7 shadow-soft md:p-10">
            <AnimatePresence mode="wait">
              <motion.div key={type} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.35 }}>
                <motion.span
                  initial={{ scale: 0, rotate: -30 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: "spring", stiffness: 300, damping: 14 }}
                  className="absolute right-8 top-6 hidden text-[96px] opacity-90 md:block"
                >
                  {d.emoji}
                </motion.span>
                <h3 className="max-w-lg text-[clamp(24px,2.8vw,34px)] font-extrabold">{d.headline}</h3>
                <ul className="mt-7 grid gap-3 sm:grid-cols-2">
                  {d.points.map((p, i) => (
                    <motion.li key={p} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.06 }} className="flex items-start gap-3 rounded-2xl bg-tint/70 p-4 font-semibold">
                      <Check size={18} className="mt-0.5 flex-none text-violet" strokeWidth={3} />
                      {p}
                    </motion.li>
                  ))}
                </ul>
                {plan && (
                  <a href="#pricing" className="group mt-8 flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-violet/40 bg-violet/5 p-4 transition-colors hover:bg-violet/10">
                    <span className="text-sm font-semibold text-muted">{t("Recommended plan", "প্রস্তাবিত প্ল্যান")}</span>
                    <b className="text-ink">{lang === "bn" && plan.nameBn ? plan.nameBn : plan.name}</b>
                    <span className="rounded-full bg-lime px-2.5 py-1 text-xs font-extrabold">
                      {isPerStudent(plan) ? `৳${formatNum(plan.perStudentFeeBdt, lang)} / ${t("student", "শিক্ষার্থী")}` : `৳${formatNum(plan.priceBdt, lang)} / ${t("month", "মাস")}`}
                    </span>
                    <ArrowRight size={16} className="ml-auto text-violet transition-transform group-hover:translate-x-1" />
                  </a>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
