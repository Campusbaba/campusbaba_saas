"use client";

import { AnimatePresence, motion, useMotionValue, useScroll, useSpring, useTransform } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, BookOpen, Check, ClipboardCheck, LayoutGrid, MessageSquare, PenLine, Play, Wallet } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { Magnetic, staggerChild, staggerParent } from "@/components/ui/motion";
import { formatNum, useLang } from "@/lib/i18n";
import { APP_URL, DEMO_URL } from "@/lib/plans";
import { BrandIcon } from "@/components/ui/Logo";

const WORDS = {
  en: ["school", "college", "madrasa", "coaching center", "campus"],
  bn: ["স্কুল", "কলেজ", "মাদ্রাসা", "কোচিং সেন্টার", "ক্যাম্পাস"],
};

// Demo data shown in the dashboard mockup (illustrative, not real customer data).
const PAYMENTS = [
  { title: "Fee received · ৳2,500", sub: "via bKash · Class 7, Roll 12", color: "var(--color-bkash)", amt: 2500, mark: "b" },
  { title: "Fee received · ৳1,800", sub: "via Nagad · Class 4, Roll 3", color: "var(--color-nagad)", amt: 1800, mark: "N" },
  { title: "Admission fee · ৳5,000", sub: "via bKash · New student", color: "var(--color-bkash)", amt: 5000, mark: "b" },
  { title: "Fee received · ৳3,200", sub: "via Rocket · Class 10, Roll 27", color: "var(--color-rocket)", amt: 3200, mark: "R" },
];

export function Hero({ trialDays }: { trialDays: number }) {
  const { t, lang } = useLang();
  const ref = useRef<HTMLElement>(null);

  // Rotating word
  const [wordIdx, setWordIdx] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setWordIdx((i) => i + 1), 2400);
    return () => clearInterval(id);
  }, []);
  const words = WORDS[lang];
  const word = words[wordIdx % words.length];

  // Scroll parallax
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const visualY = useTransform(scrollYProgress, [0, 1], [0, 140]);
  const copyY = useTransform(scrollYProgress, [0, 1], [0, 60]);
  const fade = useTransform(scrollYProgress, [0, 0.8], [1, 0]);
  const blobY = useTransform(scrollYProgress, [0, 1], [0, -200]);

  return (
    <section ref={ref} id="top" className="relative overflow-hidden pt-[72px]">
      {/* background */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <motion.div style={{ y: blobY }} className="absolute -right-24 -top-40 h-[520px] w-[520px] rounded-full bg-[#bfdbfe] opacity-60 blur-[80px]" />
        <motion.div
          style={{ y: blobY }}
          animate={{ x: [0, 40, -30, 0], y: [0, -30, 30, 0] }}
          transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
          className="absolute right-[320px] top-[220px] h-[420px] w-[420px] rounded-full bg-[#bae6fd] opacity-40 blur-[80px]"
        />
        <motion.div
          animate={{ x: [0, -30, 40, 0], y: [0, 40, -20, 0] }}
          transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -left-44 top-28 h-[380px] w-[380px] rounded-full bg-[#c7d2fe] opacity-50 blur-[80px]"
        />
        <div className="grid-bg absolute inset-0 opacity-60" />
      </div>

      <div className="container-x relative grid items-center gap-14 pb-20 pt-12 lg:grid-cols-[1.02fr_1fr] lg:pt-16">
        {/* copy */}
        <motion.div style={{ y: copyY, opacity: fade }} variants={staggerParent} initial="hidden" animate="show" className="min-w-0">
          <motion.a
            variants={staggerChild}
            href="#features"
            className="inline-flex items-center gap-2.5 rounded-full border border-line bg-white py-1.5 pl-3.5 pr-2 text-sm text-ink-2 shadow-[0_6px_20px_-10px_rgb(0_0_0/0.15)] transition hover:-translate-y-0.5 hover:border-brand"
          >
            <span className="h-2 w-2 animate-ping-soft rounded-full bg-green-500" />
            <span>
              <b className="text-brand">{t("New", "নতুন")}</b> · {t("Collect fees with bKash, Nagad & Rocket", "বিকাশ, নগদ ও রকেটে ফি আদায়")}
            </span>
            <span className="grid h-6 w-6 place-items-center rounded-full bg-tint text-brand">
              <ArrowRight size={13} />
            </span>
          </motion.a>

          <motion.h1 variants={staggerChild} className="mb-5 mt-6 text-[clamp(40px,5.6vw,72px)] font-extrabold tracking-[-0.04em]">
            {t("Run your entire", "আপনার পুরো")}
            <br />
            <span className="relative inline-flex h-[1.15em] overflow-hidden align-bottom">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={word}
                  initial={{ y: "100%", opacity: 0, filter: "blur(8px)" }}
                  animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
                  exit={{ y: "-100%", opacity: 0, filter: "blur(8px)" }}
                  transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                  className="text-gradient inline-block whitespace-nowrap pb-1"
                >
                  {word}
                </motion.span>
              </AnimatePresence>
            </span>
            <br />
            {t("from one screen.", "এক স্ক্রিনে চালান।")}
          </motion.h1>

          <motion.p variants={staggerChild} className="max-w-[540px] text-lg text-muted md:text-[19px]">
            {t(
              "Attendance, fees with bKash & Nagad, exams, results, routines and parent SMS, all in one place. Set up in an afternoon. No IT team needed.",
              "হাজিরা, বিকাশ ও নগদে ফি, পরীক্ষা, রেজাল্ট, রুটিন আর অভিভাবকদের SMS, সব এক জায়গায়। এক বিকেলেই সেটআপ। আইটি টিমের দরকার নেই।",
            )}
          </motion.p>

          <motion.div variants={staggerChild} className="mb-6 mt-8 flex flex-col gap-3.5 sm:flex-row sm:flex-wrap">
            <Magnetic>
              <a href={`${APP_URL}/onboarding`} className={buttonClass("primary", "lg", "w-full sm:w-auto")}>
                {t(`Start your ${trialDays}-day free trial`, `${formatNum(trialDays, "bn")} দিনের ফ্রি ট্রায়াল শুরু করুন`)}
                <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" />
              </a>
            </Magnetic>
            <a href={DEMO_URL} target="_blank" rel="noopener noreferrer" className={buttonClass("outline", "lg")}>
              <span className="grid h-[26px] w-[26px] place-items-center rounded-full bg-tint text-brand">
                <Play size={11} fill="currentColor" />
              </span>
              {t("Try live demo", "লাইভ ডেমো দেখুন")}
            </a>
          </motion.div>

          <motion.ul variants={staggerChild} className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-ink-2">
            {[t("No payment needed today", "আজ কোনো পেমেন্ট লাগবে না"), t("Pay with bKash or bank", "বিকাশ বা ব্যাংকে পেমেন্ট"), t("Bangla & English", "বাংলা ও ইংরেজি")].map((x) => (
              <li key={x} className="flex items-center gap-1.5">
                <Check size={15} className="text-brand" strokeWidth={3} /> {x}
              </li>
            ))}
          </motion.ul>
        </motion.div>

        {/* visual */}
        <motion.div
          style={{ y: visualY }}
          initial={{ opacity: 0, y: 60, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 1.1, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="relative mx-auto w-full min-w-0 max-w-[640px]"
        >
          <DashboardMock />
        </motion.div>
      </div>

      <InstitutionMarquee />
    </section>
  );
}

/* ------------------------------------------------------------------ */

function DashboardMock() {
  const { lang } = useLang();
  const rx = useMotionValue(4);
  const ry = useMotionValue(-8);
  const rotateX = useSpring(rx, { stiffness: 120, damping: 18 });
  const rotateY = useSpring(ry, { stiffness: 120, damping: 18 });

  const [present, setPresent] = useState(1184);
  const [fees, setFees] = useState(842500);
  const [sms, setSms] = useState(3912);
  const [payIdx, setPayIdx] = useState(0);
  const [ring, setRing] = useState(0);

  useEffect(() => {
    const ringTimer = setTimeout(() => setRing(0.96), 900);
    const id = setInterval(() => {
      setPayIdx((i) => {
        const next = i + 1;
        setFees((f) => f + PAYMENTS[next % PAYMENTS.length].amt);
        return next;
      });
      setPresent((p) => Math.min(1240, p + Math.floor(Math.random() * 4)));
      setSms((s) => s + 2 + Math.floor(Math.random() * 9));
    }, 3200);
    return () => {
      clearInterval(id);
      clearTimeout(ringTimer);
    };
  }, []);

  const pay = PAYMENTS[payIdx % PAYMENTS.length];
  const nav = [
    [LayoutGrid, "Dashboard"],
    [ClipboardCheck, "Attendance"],
    [Wallet, "Fees"],
    [PenLine, "Exams"],
    [MessageSquare, "SMS"],
    [BookOpen, "Routines"],
  ] as const;

  return (
    <div
      className="relative [perspective:1400px]"
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        const r = e.currentTarget.getBoundingClientRect();
        ry.set(((e.clientX - r.left) / r.width - 0.5) * 16);
        rx.set(-((e.clientY - r.top) / r.height - 0.5) * 12);
      }}
      onPointerLeave={() => {
        rx.set(4);
        ry.set(-8);
      }}
    >
      <motion.div
        style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
        className="overflow-hidden rounded-[22px] border border-line bg-white shadow-deep"
      >
        <div className="flex items-center gap-1.5 border-b border-line bg-[#f1f5f9] px-3.5 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ff6b6b]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#ffc947]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#4ade80]" />
          <a
            href={DEMO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-3 flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-white px-2 py-1 text-[11.5px] text-muted transition-colors hover:border-brand hover:text-brand"
          >
            <BrandIcon size={14} className="flex-none rounded-[4px]" />
            <span className="truncate">demo.campusbaba.com/admin/dashboard</span>
          </a>
        </div>
        <div className="grid min-h-[380px] sm:grid-cols-[132px_1fr]">
          <aside className="hidden flex-col gap-0.5 border-r border-line p-2.5 sm:flex">
            <div className="mb-2 flex items-center gap-2 px-1.5 pt-0.5 text-[13px] font-extrabold tracking-tight">
              <BrandIcon size={24} className="rounded-md" />
              <span>
                campus<span className="text-brand">baba</span>
              </span>
            </div>
            {nav.map(([Icon, label], i) => (
              <div key={label} className={`flex items-center gap-2 rounded-[10px] px-2.5 py-2 text-[12.5px] font-semibold ${i === 0 ? "bg-tint text-brand" : "text-muted"}`}>
                <Icon size={14} /> {label}
              </div>
            ))}
          </aside>
          <div className="flex min-w-0 flex-col gap-3 p-4">
            <div className="text-[15px] font-bold">Good morning, Principal 👋</div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <Kpi label="Present today">
                <strong className="text-[17px] font-extrabold tabular-nums">
                  {formatNum(present, lang)}
                  <em className="text-[11px] font-semibold not-italic text-muted">/1,240</em>
                </strong>
                <div className="h-[5px] overflow-hidden rounded bg-tint">
                  <motion.div animate={{ width: `${(present / 1240) * 100}%` }} className="h-full rounded bg-linear-to-r from-brand to-accent" />
                </div>
              </Kpi>
              <Kpi label="Fees collected (Dec)">
                <motion.strong key={fees} initial={{ color: "#16a34a" }} animate={{ color: "#0f172a" }} transition={{ duration: 1.2 }} className="text-[17px] font-extrabold tabular-nums">
                  ৳{formatNum(fees, lang)}
                </motion.strong>
                <span className="text-[10.5px] font-bold text-green-600">▲ 18%</span>
              </Kpi>
              <Kpi label="SMS delivered" className="hidden sm:flex">
                <strong className="text-[17px] font-extrabold tabular-nums">{formatNum(sms, lang)}</strong>
                <span className="text-[10.5px] font-bold text-muted">99.4% rate</span>
              </Kpi>
            </div>
            <div className="rounded-[14px] border border-line px-3 pb-1 pt-2.5">
              <div className="mb-1 flex items-center justify-between text-xs font-bold">
                <span>Fee collection</span>
                <div className="flex gap-1 text-[10px]">
                  <span className="rounded-full bg-ink px-2 py-0.5 text-white">Week</span>
                  <span className="rounded-full bg-[#f1f5f9] px-2 py-0.5 text-muted">Month</span>
                </div>
              </div>
              <svg viewBox="0 0 300 110" preserveAspectRatio="none" className="h-[100px] w-full">
                <defs>
                  <linearGradient id="hero-g" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity=".45" />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <motion.path
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 1.6, duration: 1 }}
                  d="M0,90 C30,80 45,60 75,64 S120,40 150,46 S200,20 225,28 S270,10 300,14 L300,110 L0,110 Z"
                  fill="url(#hero-g)"
                />
                <motion.path
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ delay: 0.7, duration: 2, ease: [0.22, 1, 0.36, 1] }}
                  d="M0,90 C30,80 45,60 75,64 S120,40 150,46 S200,20 225,28 S270,10 300,14"
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div className="flex flex-col gap-1.5">
              {[
                ["RA", "Rafiq Ahmed · Class 8", "#ff8a65", true],
                ["NS", "Nusrat Sultana · Class 6", "#4dd0e1", true],
                ["TH", "Tanvir Hasan · Class 10", "#aed581", false],
              ].map(([i, n, c, ok]) => (
                <div key={i as string} className="flex items-center gap-2.5 rounded-[10px] bg-[#f8fafc] px-2 py-1.5 text-xs font-semibold">
                  <Avatar initials={i as string} color={c as string} />
                  <span className="truncate">{n}</span>
                  <b className={`ml-auto rounded-full px-2 py-0.5 text-[10.5px] ${ok ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>{ok ? "Paid" : "Due"}</b>
                </div>
              ))}
            </div>
          </div>
        </div>
      </motion.div>

      {/* floating payment toast */}
      <motion.div
        animate={{ y: [0, -10, 0] }}
        transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
        className="absolute -bottom-8 left-2 z-10 sm:-left-11 sm:bottom-[70px]"
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={payIdx}
            initial={{ opacity: 0, scale: 0.85, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: -8 }}
            transition={{ type: "spring", stiffness: 320, damping: 24 }}
            className="flex items-center gap-3 rounded-2xl border border-line bg-white/90 py-3 pl-3 pr-4 text-[13px] shadow-soft backdrop-blur"
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl font-extrabold text-white" style={{ background: pay.color }}>
              ৳
            </span>
            <div>
              <b className="block text-[13.5px]">{pay.title}</b>
              <small className="text-xs text-muted">{pay.sub}</small>
            </div>
          </motion.div>
        </AnimatePresence>
      </motion.div>

      <motion.div
        animate={{ y: [0, -10, 0] }}
        transition={{ duration: 6, delay: 3, repeat: Infinity, ease: "easeInOut" }}
        className="absolute -right-6 top-14 z-10 hidden items-center gap-3 rounded-2xl border border-line bg-white/90 py-3 pl-3 pr-4 shadow-soft backdrop-blur sm:flex"
      >
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-green-500 text-white">
          <Check size={18} strokeWidth={3} />
        </span>
        <div>
          <b className="block text-[13.5px]">SMS sent to 1,240 parents</b>
          <small className="text-xs text-muted">&quot;School closed tomorrow&quot;</small>
        </div>
      </motion.div>

      <motion.div
        animate={{ y: [0, -8, 0] }}
        transition={{ duration: 7, delay: 1.5, repeat: Infinity, ease: "easeInOut" }}
        className="absolute -bottom-6 right-6 z-10 hidden items-center gap-3 rounded-[18px] bg-ink py-3 pl-3 pr-[18px] text-white shadow-deep sm:flex"
      >
        <svg viewBox="0 0 36 36" className="h-11 w-11 -rotate-90">
          <circle cx="18" cy="18" r="15" fill="none" stroke="#ffffff22" strokeWidth="4" />
          <motion.circle
            cx="18" cy="18" r="15" fill="none" stroke="#facc15" strokeWidth="4" strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: ring }}
            transition={{ duration: 1.8, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>
        <div>
          <b className="block text-lg leading-none">96%</b>
          <small className="text-[11.5px] text-[#94a3b8]">Results published</small>
        </div>
      </motion.div>
    </div>
  );
}

function Kpi({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col gap-1 rounded-[14px] border border-line px-3 py-2.5 ${className}`}>
      <small className="text-[10.5px] font-semibold text-muted">{label}</small>
      {children}
    </div>
  );
}

export function Avatar({ initials, color, size = 26 }: { initials: string; color: string; size?: number }) {
  return (
    <span className="grid flex-none place-items-center rounded-full font-extrabold text-white" style={{ background: color, width: size, height: size, fontSize: size * 0.38 }}>
      {initials}
    </span>
  );
}

function InstitutionMarquee() {
  const { t } = useLang();
  const items = [
    ["🏫", t("Primary & High Schools", "প্রাথমিক ও মাধ্যমিক স্কুল")],
    ["🎓", t("Colleges", "কলেজ")],
    ["🕌", t("Alia Madrasas", "আলিয়া মাদ্রাসা")],
    ["📖", t("Qawmi & Hifz Madrasas", "কওমি ও হিফজ মাদ্রাসা")],
    ["📚", t("Coaching Centers", "কোচিং সেন্টার")],
    ["🌐", t("English Medium", "ইংলিশ মিডিয়াম")],
    ["👩‍🏫", t("Private Tutors", "প্রাইভেট টিউটর")],
  ];
  return (
    <div className="mask-fade-x group relative overflow-hidden border-y border-line bg-white/60 py-5">
      <div className="flex w-max animate-marquee gap-14 group-hover:[animation-play-state:paused]">
        {[...items, ...items].map(([icon, label], i) => (
          <span key={i} className="whitespace-nowrap text-lg font-bold text-ink-2/70">
            {icon} {label}
          </span>
        ))}
      </div>
    </div>
  );
}
