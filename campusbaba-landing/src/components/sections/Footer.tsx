"use client";

import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { useState } from "react";
import { ArrowUp, MessageCircle } from "lucide-react";
import { useLenis } from "lenis/react";
import { BrandIcon, Logo } from "@/components/ui/Logo";
import { useLang } from "@/lib/i18n";
import { APP_URL, DEMO_URL } from "@/lib/plans";

export function Footer() {
  const { t } = useLang();
  const cols: [string, [string, string][]][] = [
    [t("Product", "প্রোডাক্ট"), [[t("Features", "ফিচার"), "#features"], [t("Apps", "অ্যাপ"), "#apps"], [t("Pricing", "মূল্য"), "#pricing"], [t("FAQ", "প্রশ্নোত্তর"), "#faq"]]],
    [t("Get started", "শুরু করুন"), [[t("Try live demo", "লাইভ ডেমো"), DEMO_URL], [t("Start free trial", "ফ্রি ট্রায়াল"), `${APP_URL}/onboarding`], [t("Sign in", "লগইন"), `${APP_URL}/login`], [t("Online admission", "অনলাইন ভর্তি"), `${APP_URL}/admission`], [t("Request a callback", "কলব্যাক"), "#contact"]]],
    [t("Who it's for", "কাদের জন্য"), [[t("Schools", "স্কুল"), "#institutions"], [t("Colleges", "কলেজ"), "#institutions"], [t("Madrasas", "মাদ্রাসা"), "#institutions"], [t("Coaching centers", "কোচিং সেন্টার"), "#institutions"]]],
  ];
  return (
    <footer className="relative mt-10 overflow-hidden bg-ink pb-8 pt-20 text-[#cbd5e1]">
      <div className="container-x grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div>
          <Logo light height={46} />
          <p className="mt-5 max-w-xs">{t("The all-in-one platform for schools, colleges, madrasas and coaching centers in Bangladesh.", "বাংলাদেশের স্কুল, কলেজ, মাদ্রাসা ও কোচিং সেন্টারের জন্য অল-ইন-ওয়ান প্ল্যাটফর্ম।")}</p>
        </div>
        {cols.map(([h, links]) => (
          <div key={h}>
            <h5 className="mb-3.5 font-bold text-white">{h}</h5>
            {links.map(([label, href]) => (
              <a key={label} href={href} className="block py-1 transition-all hover:translate-x-1 hover:text-sun">
                {label}
              </a>
            ))}
          </div>
        ))}
      </div>
      <motion.div
        initial={{ opacity: 0, y: 60 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 1.2 }}
        aria-hidden
        className="container-x mt-16 flex select-none items-center justify-center gap-[2vw] text-[clamp(56px,13vw,190px)] font-extrabold leading-none tracking-[-0.05em] text-white/[0.05]"
      >
        <BrandIcon size={180} className="h-[0.9em] w-auto opacity-[0.08] grayscale" />
        campusbaba
      </motion.div>
      <div className="container-x mt-6 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/10 pt-6 text-sm">
        <span className="flex items-center gap-2.5">
          <BrandIcon size={22} className="rounded-md" /> © {new Date().getFullYear()} campusbaba
        </span>
        <span>{t("Made by Corpusian", "Made by Corpusian")}</span>
      </div>
    </footer>
  );
}

export function FloatingActions() {
  const { t } = useLang();
  const lenis = useLenis();
  const { scrollY } = useScroll();
  const [show, setShow] = useState(false);
  useMotionValueEvent(scrollY, "change", (y) => setShow(y > 900));

  return (
    <div className="fixed bottom-6 right-6 z-40 flex flex-col items-end gap-3">
      <AnimatePresence>
        {show && (
          <motion.button
            initial={{ opacity: 0, y: 20, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.8 }}
            whileHover={{ y: -3 }}
            onClick={() => (lenis ? lenis.scrollTo(0, { duration: 1.6 }) : window.scrollTo({ top: 0, behavior: "smooth" }))}
            aria-label={t("Back to top", "উপরে যান")}
            className="mr-2 grid h-11 w-11 place-items-center rounded-full border border-line bg-white shadow-soft transition-colors hover:bg-brand hover:text-white"
          >
            <ArrowUp size={18} />
          </motion.button>
        )}
      </AnimatePresence>
      <motion.a
        href="#contact"
        whileHover={{ scale: 1.08, rotate: -8 }}
        whileTap={{ scale: 0.92 }}
        className="group relative grid h-[60px] w-[60px] place-items-center rounded-full bg-linear-to-br from-green-500 to-green-600 text-white shadow-[0_14px_30px_-8px_rgb(34_197_94/0.7)]"
        aria-label={t("Talk to us", "কথা বলুন")}
      >
        <motion.span
          aria-hidden
          animate={{ scale: [1, 1.6], opacity: [0.7, 0] }}
          transition={{ duration: 2.2, repeat: Infinity }}
          className="absolute inset-0 rounded-full border-2 border-green-500"
        />
        <MessageCircle size={26} />
        <span className="pointer-events-none absolute right-[72px] whitespace-nowrap rounded-xl bg-ink px-3.5 py-2 text-[13.5px] font-semibold opacity-0 transition-all group-hover:opacity-100">
          {t("Need help? Talk to us", "সাহায্য লাগবে? কথা বলুন")}
        </span>
      </motion.a>
    </div>
  );
}
