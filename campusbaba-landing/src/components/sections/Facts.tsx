"use client";

import { motion } from "motion/react";
import { AnimatedNumber, staggerChild, staggerParent } from "@/components/ui/motion";
import { useLang } from "@/lib/i18n";

/** Product facts — all true by construction (plans + trial come from the API). */
export function Facts({ perStudentFee, trialDays, planCount }: { perStudentFee: number; trialDays: number; planCount: number }) {
  const { t } = useLang();
  const facts = [
    { prefix: "৳", value: perStudentFee, suffix: "", label: t("per student per month, on pay-as-you-grow plans", "প্রতি শিক্ষার্থী প্রতি মাসে, পে-অ্যাজ-ইউ-গ্রো প্ল্যানে") },
    { prefix: "", value: trialDays, suffix: t(" days", " দিন"), label: t("free trial, with no payment today", "ফ্রি ট্রায়াল, আজ কোনো পেমেন্ট নয়") },
    { prefix: "", value: 4, suffix: "", label: t("apps: admin, teacher, parent & student", "অ্যাপ: অ্যাডমিন, শিক্ষক, অভিভাবক ও শিক্ষার্থী") },
    { prefix: "", value: planCount, suffix: "", label: t("plans, from solo tutors to multi-campus", "প্ল্যান, একক টিউটর থেকে মাল্টি-ক্যাম্পাস") },
  ];
  return (
    <section className="py-16 md:py-20">
      <motion.div
        variants={staggerParent}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: "-80px" }}
        className="container-x grid grid-cols-2 gap-5 lg:grid-cols-4"
      >
        {facts.map((f) => (
          <motion.div key={f.label} variants={staggerChild} className="rounded-3xl p-4 text-center md:p-6">
            <strong className="block bg-linear-to-b from-ink from-30% to-[#6d68a0] bg-clip-text text-[clamp(38px,4vw,54px)] font-extrabold tracking-[-0.04em] text-transparent">
              {f.prefix}
              <AnimatedNumber value={f.value} duration={1.8} />
              {f.suffix}
            </strong>
            <p className="mt-1 text-[15px] font-semibold text-muted">{f.label}</p>
          </motion.div>
        ))}
      </motion.div>
    </section>
  );
}
