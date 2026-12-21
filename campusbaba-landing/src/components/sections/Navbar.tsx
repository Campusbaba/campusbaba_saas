"use client";

import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { Logo } from "@/components/ui/Logo";
import { buttonClass } from "@/components/ui/Button";
import { Magnetic } from "@/components/ui/motion";
import { useLang } from "@/lib/i18n";
import { APP_URL, DEMO_URL } from "@/lib/plans";

const SECTION_IDS = ["#features", "#apps", "#institutions", "#pricing", "#faq"];

export function Navbar() {
  const { t, lang, setLang } = useLang();
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState("");

  // Hide on scroll down, show on scroll up.
  useMotionValueEvent(scrollY, "change", (y) => {
    const prev = scrollY.getPrevious() ?? 0;
    setScrolled(y > 10);
    setHidden(y > 600 && y > prev && !open);
  });

  const labels = [t("Features", "ফিচার"), t("Apps", "অ্যাপ"), t("Who it's for", "কাদের জন্য"), t("Pricing", "মূল্য"), t("FAQ", "প্রশ্নোত্তর")];
  const links = SECTION_IDS.map((href, i) => ({ href, label: labels[i] }));

  // Highlight the section currently in view.
  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(`#${e.target.id}`)),
      { rootMargin: "-45% 0px -50% 0px" },
    );
    SECTION_IDS.forEach((id) => {
      const el = document.querySelector(id);
      if (el) obs.observe(el);
    });
    return () => obs.disconnect();
  }, []);

  return (
    <motion.header
      animate={{ y: hidden ? -90 : 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={clsx(
        "fixed inset-x-0 top-0 z-50 transition-[background,box-shadow] duration-300",
        (scrolled || open) && "bg-paper/80 shadow-[0_1px_0_var(--color-line),0_10px_30px_-20px_rgb(0_0_0/0.2)] backdrop-blur-xl backdrop-saturate-150",
      )}
    >
      <div className="container-x flex h-[72px] items-center gap-4 lg:gap-7">
        <span className="sm:hidden">
          <Logo height={32} />
        </span>
        <span className="hidden sm:block">
          <Logo height={42} />
        </span>

        <nav className="ml-3 hidden gap-1 lg:flex">
          {links.map((l) => (
            <a key={l.href} href={l.href} className="relative rounded-full px-3.5 py-2 text-[15px] font-semibold text-ink-2 transition-colors hover:text-brand">
              {active === l.href && (
                <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-full bg-tint" transition={{ type: "spring", stiffness: 400, damping: 32 }} />
              )}
              <span className={clsx("relative", active === l.href && "text-brand")}>{l.label}</span>
            </a>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2.5">
          <div className="relative flex rounded-full bg-tint p-[3px]" role="group" aria-label="Language">
            {(["en", "bn"] as const).map((l) => (
              <button
                key={l}
                onClick={() => setLang(l)}
                className={clsx("relative rounded-full px-3 py-1 text-[13px] font-bold transition-colors", lang === l ? "text-brand" : "text-muted")}
              >
                {lang === l && <motion.span layoutId="lang-pill" className="absolute inset-0 rounded-full bg-white shadow-sm" />}
                <span className="relative">{l === "en" ? "EN" : "বাং"}</span>
              </button>
            ))}
          </div>
          {/* wrapper owns the responsive display, so it can't clash with the buttons' own inline-flex */}
          <div className="hidden items-center gap-2.5 md:flex">
            <a href={DEMO_URL} target="_blank" rel="noopener noreferrer" className={buttonClass("outline")}>
              {t("Live demo", "লাইভ ডেমো")}
            </a>
            <a href={`${APP_URL}/login`} className={buttonClass("ghost")}>
              {t("Sign in", "লগইন")}
            </a>
            <Magnetic>
              <a href={`${APP_URL}/onboarding`} className={buttonClass("primary")}>
                {t("Start free", "ফ্রি শুরু করুন")}
              </a>
            </Magnetic>
          </div>
          <button
            aria-label="Menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="relative grid h-[42px] w-[42px] place-items-center rounded-xl bg-tint lg:hidden"
          >
            <motion.span animate={open ? { rotate: 45, y: 0 } : { rotate: 0, y: -4 }} className="absolute h-0.5 w-5 rounded bg-ink" />
            <motion.span animate={open ? { rotate: -45, y: 0 } : { rotate: 0, y: 4 }} className="absolute h-0.5 w-5 rounded bg-ink" />
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.nav
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-b border-line lg:hidden"
          >
            <div className="container-x flex flex-col py-3">
              {links.map((l, i) => (
                <motion.a
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  initial={{ opacity: 0, x: -16 }}
                  animate={{ opacity: 1, x: 0, transition: { delay: 0.05 * i } }}
                  className="rounded-xl px-3 py-3.5 text-lg font-semibold hover:bg-tint"
                >
                  {l.label}
                </motion.a>
              ))}
              <div className="mt-2 grid grid-cols-2 gap-2 pb-3">
                <a href={DEMO_URL} target="_blank" rel="noopener noreferrer" className={buttonClass("outline", "md", "col-span-2")}>{t("Try live demo", "লাইভ ডেমো দেখুন")}</a>
                <a href={`${APP_URL}/login`} className={buttonClass("outline")}>{t("Sign in", "লগইন")}</a>
                <a href={`${APP_URL}/onboarding`} className={buttonClass("primary")}>{t("Start free", "ফ্রি শুরু করুন")}</a>
              </div>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </motion.header>
  );
}
