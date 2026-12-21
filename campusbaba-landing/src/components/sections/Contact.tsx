"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import clsx from "clsx";
import { ArrowRight, Check, Loader2, Play } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { Magnetic, Reveal } from "@/components/ui/motion";
import { formatNum, useLang } from "@/lib/i18n";
import { APP_URL, DEMO_URL } from "@/lib/plans";
import { BrandIcon } from "@/components/ui/Logo";

const BD_MOBILE = /^(?:\+?88)?01[3-9]\d{8}$/;

export function Contact({ trialDays }: { trialDays: number }) {
  const { t } = useLang();
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [name, setName] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const data = Object.fromEntries(fd) as Record<string, string>;
    const errs = {
      name: !data.name?.trim(),
      institution: !data.institution?.trim(),
      phone: !BD_MOBILE.test((data.phone ?? "").replace(/[\s-]/g, "")),
      type: !data.type,
    };
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return;
    setState("sending");
    setName(data.name.trim().split(" ")[0]);
    try {
      const res = await fetch("/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      setState(res.ok ? "done" : "error");
    } catch {
      setState("error");
    }
  }

  return (
    <section id="contact" className="py-16 md:py-24">
      <div className="container-x">
        <Reveal>
          <div className="relative grid items-center gap-12 overflow-hidden rounded-[36px] bg-ink p-7 text-white md:p-16 lg:grid-cols-[1.1fr_1fr]">
            <motion.div
              aria-hidden
              animate={{ rotate: 360 }}
              transition={{ duration: 40, repeat: Infinity, ease: "linear" }}
              className="pointer-events-none absolute -left-1/4 -top-1/2 h-[900px] w-[900px] bg-[conic-gradient(from_0deg,transparent,rgb(37_99_235/0.35),transparent_30%,rgb(56_189_248/0.25),transparent_60%)] blur-3xl"
            />
            <div className="relative">
              <motion.div
                animate={{ y: [0, -10, 0], rotate: [0, -4, 0] }}
                transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
                className="mb-6 w-fit rounded-[22px] shadow-[0_20px_50px_-12px_rgb(59_130_246/0.7)]"
              >
                <BrandIcon size={76} className="rounded-[22px]" />
              </motion.div>
              <h2 className="text-[clamp(32px,4vw,50px)] font-extrabold">
                {t("Ready to run your institution ", "আপনার প্রতিষ্ঠান চালান ")}
                <span className="text-gradient-light">{t("the easy way?", "সহজ উপায়ে।")}</span>
              </h2>
              <p className="mb-7 mt-4 text-lg text-[#cbd5e1]">
                {t(
                  `Start your ${trialDays}-day free trial now, or leave your number and we'll call you for a walkthrough.`,
                  `এখনই ${formatNum(trialDays, "bn")} দিনের ফ্রি ট্রায়াল শুরু করুন, অথবা নম্বর দিন, আমরা কল করে দেখিয়ে দেব।`,
                )}
              </p>
              <div className="flex flex-wrap items-center gap-3.5">
                <Magnetic>
                  <a href={`${APP_URL}/onboarding`} className={buttonClass("sun", "lg")}>
                    {t("Start free trial", "ফ্রি ট্রায়াল শুরু করুন")} <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" />
                  </a>
                </Magnetic>
                <a
                  href={DEMO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClass("outline", "lg", "border-white/25 bg-white/10 text-white hover:border-sun hover:bg-white/15 hover:text-sun")}
                >
                  <Play size={14} fill="currentColor" />
                  {t("Try live demo", "লাইভ ডেমো দেখুন")}
                </a>
              </div>
            </div>

            <form onSubmit={onSubmit} noValidate className="relative grid gap-3.5 rounded-3xl border border-white/10 bg-white/[0.06] p-6 backdrop-blur-md md:p-7">
              <p className="font-bold">{t("Request a callback", "কলব্যাকের অনুরোধ")}</p>
              <Field name="name" label={t("Your name", "আপনার নাম")} error={errors.name} />
              <Field name="institution" label={t("Institution name", "প্রতিষ্ঠানের নাম")} error={errors.institution} />
              <Field name="phone" label={t("Mobile number (01XXXXXXXXX)", "মোবাইল নম্বর (01XXXXXXXXX)")} error={errors.phone} inputMode="tel" />
              <div className="relative">
                <select
                  name="type"
                  defaultValue=""
                  className={clsx(
                    "peer w-full appearance-none rounded-2xl border-[1.5px] bg-white/5 px-4 pb-2 pt-[22px] text-[15.5px] text-white outline-none transition-colors focus:border-sun [&>option]:text-ink",
                    errors.type ? "border-[#ff6b8b]" : "border-white/15",
                  )}
                >
                  <option value="" disabled hidden />
                  <option value="school">{t("School", "স্কুল")}</option>
                  <option value="college">{t("College", "কলেজ")}</option>
                  <option value="madrasa">{t("Madrasa", "মাদ্রাসা")}</option>
                  <option value="coaching">{t("Coaching center", "কোচিং সেন্টার")}</option>
                  <option value="english_medium">{t("English medium", "ইংলিশ মিডিয়াম")}</option>
                </select>
                <label className="pointer-events-none absolute left-4 top-1.5 text-[11.5px] font-bold text-sun">{t("Institution type", "প্রতিষ্ঠানের ধরন")}</label>
              </div>
              <button type="submit" disabled={state === "sending"} className={buttonClass("sun", "lg", "w-full")}>
                {state === "sending" ? <Loader2 size={18} className="animate-spin" /> : t("Call me back", "আমাকে কল করুন")}
              </button>
              {state === "error" && <p className="text-sm text-[#ff8fa6]">{t("Something went wrong. Please try again.", "কিছু ভুল হয়েছে। আবার চেষ্টা করুন।")}</p>}

              <AnimatePresence>
                {state === "done" && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 grid place-content-center gap-2 rounded-3xl bg-ink text-center">
                    <motion.span
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ type: "spring", stiffness: 260, damping: 14, delay: 0.1 }}
                      className="mx-auto mb-2 grid h-[72px] w-[72px] place-items-center rounded-full border-[3px] border-sun text-sun"
                    >
                      <motion.span initial={{ scale: 0, rotate: -45 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.35, type: "spring" }}>
                        <Check size={34} strokeWidth={3} />
                      </motion.span>
                    </motion.span>
                    <h3 className="text-2xl font-extrabold">{t(`Thanks, ${name}!`, `ধন্যবাদ, ${name}!`)}</h3>
                    <p className="text-[#cbd5e1]">{t("We'll call you soon.", "আমরা শিগগিরই কল করব।")}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </form>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function Field({ name, label, error, inputMode }: { name: string; label: string; error?: boolean; inputMode?: "tel" }) {
  return (
    <motion.div animate={error ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }} transition={{ duration: 0.4 }} className="relative">
      <input
        name={name}
        placeholder=" "
        inputMode={inputMode}
        className={clsx(
          "peer w-full rounded-2xl border-[1.5px] bg-white/5 px-4 pb-2 pt-[22px] text-[15.5px] text-white outline-none transition-colors focus:border-sun focus:bg-white/[0.08]",
          error ? "border-[#ff6b8b]" : "border-white/15",
        )}
      />
      <label
        className={clsx(
          "pointer-events-none absolute left-4 top-[15px] text-[15px] transition-all duration-200",
          "peer-focus:top-1.5 peer-focus:text-[11.5px] peer-focus:font-bold peer-focus:text-sun",
          "peer-[:not(:placeholder-shown)]:top-1.5 peer-[:not(:placeholder-shown)]:text-[11.5px] peer-[:not(:placeholder-shown)]:font-bold peer-[:not(:placeholder-shown)]:text-sun",
          error ? "text-[#ff8fa6]" : "text-[#94a3b8]",
        )}
      >
        {label}
      </label>
    </motion.div>
  );
}
