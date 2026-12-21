"use client";

import { motion, useMotionValueEvent, useScroll, useSpring } from "motion/react";
import { useRef, useState } from "react";
import clsx from "clsx";
import { SectionHeading } from "@/components/ui/motion";
import { formatNum, useLang } from "@/lib/i18n";

export function Steps({ trialDays }: { trialDays: number }) {
  const { t, lang } = useLang();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 75%", "end 55%"] });
  const progress = useSpring(scrollYProgress, { stiffness: 100, damping: 26 });
  const [lit, setLit] = useState(-1);
  useMotionValueEvent(progress, "change", (v) => setLit(Math.floor(v * 3.999)));

  // Mirrors the self-service sign-up flow (campusBaba_ui/src/app/onboarding).
  const steps = [
    { title: t("Create your account", "অ্যাকাউন্ট খুলুন"), desc: t("Verify your mobile number with an OTP and add your institution's details.", "OTP দিয়ে মোবাইল নম্বর যাচাই করে প্রতিষ্ঠানের তথ্য দিন।") },
    { title: t("Pick a plan", "প্ল্যান বেছে নিন"), desc: t(`Choose any plan. Your ${trialDays}-day free trial starts at once, with no payment.`, `যেকোনো প্ল্যান নিন। ${formatNum(trialDays, lang)} দিনের ফ্রি ট্রায়াল সাথে সাথে শুরু, কোনো পেমেন্ট নয়।`) },
    { title: t("Import & invite", "ইমপোর্ট ও আমন্ত্রণ"), desc: t("Upload your student list and invite teachers. Guardians get their own free login.", "শিক্ষার্থী তালিকা আপলোড করে শিক্ষকদের আমন্ত্রণ জানান। অভিভাবকরা ফ্রি লগইন পান।") },
    { title: t("Go live", "চালু করুন"), desc: t("Take attendance and collect fees the same day. Pay by bKash or bank when the trial ends.", "সেদিনই হাজিরা ও ফি আদায়। ট্রায়াল শেষে বিকাশ বা ব্যাংকে পেমেন্ট।") },
  ];

  return (
    <section className="py-24 md:py-28">
      <div className="container-x">
        <SectionHeading
          eyebrow={t("Getting started", "শুরু করা সহজ")}
          title={
            <>
              {t("Live in ", "")}
              <span className="text-gradient">{t("4 simple steps.", "৪টি সহজ ধাপে")}</span>
              {t("", " চালু।")}
            </>
          }
        />
        <div ref={ref} className="relative grid gap-10 md:grid-cols-4 md:gap-6">
          {/* horizontal track (desktop) */}
          <div className="absolute left-[12.5%] right-[12.5%] top-7 hidden h-[3px] rounded bg-line md:block">
            <motion.div style={{ scaleX: progress }} className="h-full origin-left rounded bg-linear-to-r from-brand to-accent" />
          </div>
          {/* vertical track (mobile) */}
          <div className="absolute bottom-7 left-7 top-7 w-[3px] rounded bg-line md:hidden">
            <motion.div style={{ scaleY: progress }} className="h-full w-full origin-top rounded bg-linear-to-b from-brand to-accent" />
          </div>

          {steps.map((s, i) => (
            <div key={i} className="relative flex gap-5 md:block md:text-center">
              <motion.span
                animate={lit >= i ? { scale: 1.08 } : { scale: 1 }}
                className={clsx(
                  "relative z-10 grid h-[58px] w-[58px] flex-none place-items-center rounded-full border-[3px] text-[22px] font-extrabold transition-colors duration-500 md:mx-auto md:mb-5",
                  lit >= i ? "border-brand bg-linear-to-br from-brand to-accent text-white shadow-[0_10px_30px_-8px_rgb(37_99_235/0.7)]" : "border-line bg-white text-muted",
                )}
              >
                {formatNum(i + 1, lang)}
              </motion.span>
              <motion.div animate={{ opacity: lit >= i ? 1 : 0.45 }} className="pt-2 md:pt-0">
                <h4 className="mb-1.5 text-lg font-bold">{s.title}</h4>
                <p className="mx-auto max-w-[250px] text-[15px] text-muted">{s.desc}</p>
              </motion.div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
