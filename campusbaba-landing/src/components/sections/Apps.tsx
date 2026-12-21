"use client";

import { AnimatePresence, motion, useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { SectionHeading, Reveal } from "@/components/ui/motion";
import { useLang } from "@/lib/i18n";
import { BrandIcon } from "@/components/ui/Logo";
import { Avatar } from "./Hero";

type Role = "admin" | "teacher" | "parent" | "student";
const ROLES: Role[] = ["admin", "teacher", "parent", "student"];
const CYCLE_MS = 5000;

export function Apps() {
  const { t } = useLang();
  const [role, setRole] = useState<Role>("admin");
  const [paused, setPaused] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.3 });

  useEffect(() => {
    if (!inView || paused) return;
    const id = setTimeout(() => setRole((r) => ROLES[(ROLES.indexOf(r) + 1) % ROLES.length]), CYCLE_MS);
    return () => clearTimeout(id);
  }, [role, inView, paused]);

  const info: Record<Role, { icon: string; title: string; desc: string }> = {
    admin: { icon: "🧑‍💼", title: t("Admin & Principal", "অ্যাডমিন ও প্রধান শিক্ষক"), desc: t("Full control of students, finances, HR, payroll and reports.", "শিক্ষার্থী, অর্থ, এইচআর, বেতন ও রিপোর্টের পূর্ণ নিয়ন্ত্রণ।") },
    teacher: { icon: "👩‍🏫", title: t("Teachers", "শিক্ষক"), desc: t("Take attendance in 20 seconds, enter marks and set assignments.", "২০ সেকেন্ডে হাজিরা, নম্বর এন্ট্রি ও অ্যাসাইনমেন্ট।") },
    parent: { icon: "👨‍👩‍👧", title: t("Parents (free)", "অভিভাবক (ফ্রি)"), desc: t("See attendance, results and dues, and pay with bKash. One login for all their children.", "হাজিরা, ফলাফল ও বকেয়া দেখুন, বিকাশে পেমেন্ট করুন। সব সন্তানের জন্য এক লগইন।") },
    student: { icon: "🧑‍🎓", title: t("Students", "শিক্ষার্থী"), desc: t("Routines, MCQ practice, library, assignments and results.", "রুটিন, MCQ অনুশীলন, লাইব্রেরি, অ্যাসাইনমেন্ট ও ফলাফল।") },
  };

  return (
    <section id="apps" className="relative overflow-hidden bg-ink py-24 text-white md:py-28">
      <div aria-hidden className="pointer-events-none absolute -left-40 top-20 h-[500px] w-[500px] rounded-full bg-brand/25 blur-[120px]" />
      <div ref={ref} className="container-x grid items-center gap-16 lg:grid-cols-2">
        <div className="min-w-0">
          <SectionHeading
            light
            align="left"
            eyebrow={t("One platform, four apps", "এক প্ল্যাটফর্ম, চারটি অ্যাপ")}
            title={t("Everyone gets exactly what they need.", "প্রত্যেকে পায় ঠিক যা দরকার।")}
          />
          <div className="-mt-4 grid gap-2.5" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
            {ROLES.map((r) => (
              <button
                key={r}
                onClick={() => setRole(r)}
                className={clsx(
                  "relative flex items-center gap-4 overflow-hidden rounded-[18px] border px-[18px] py-4 text-left transition-colors",
                  role === r ? "border-brand/60 bg-brand/15" : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]",
                )}
              >
                <span className="grid h-[50px] w-[50px] flex-none place-items-center rounded-[14px] bg-white/[0.07] text-[26px]">{info[r].icon}</span>
                <div>
                  <b className="block text-[17px]">{info[r].title}</b>
                  <small className="text-sm text-[#94a3b8]">{info[r].desc}</small>
                </div>
                {role === r && (
                  <motion.span
                    key={`${r}-${paused}`}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: paused || !inView ? 0 : 1 }}
                    transition={{ duration: CYCLE_MS / 1000, ease: "linear" }}
                    className="absolute bottom-0 left-0 h-0.5 w-full origin-left bg-sun"
                  />
                )}
              </button>
            ))}
          </div>
        </div>

        <Reveal className="relative grid place-items-center">
          <div aria-hidden className="absolute h-[420px] w-[420px] rounded-full bg-[radial-gradient(circle,rgb(37_99_235/0.55),transparent_65%)] blur-2xl" />
          <motion.div
            initial={{ rotate: -6, y: 40 }}
            whileInView={{ rotate: 0, y: 0 }}
            viewport={{ once: true }}
            transition={{ type: "spring", stiffness: 60, damping: 14 }}
            className="relative z-10 h-[610px] w-[300px] rounded-[48px] bg-linear-to-br from-[#1e293b] to-[#0b1120] p-3 shadow-[0_0_0_2px_#334155,0_50px_100px_-20px_rgb(0_0_0/0.6)]"
          >
            <div className="absolute left-1/2 top-5 z-20 h-[26px] w-[92px] -translate-x-1/2 rounded-full bg-black" />
            <div className="relative h-full overflow-hidden rounded-[38px] bg-[#f8fafc] text-ink">
              {/* status bar with the app icon, like the installed PWA */}
              <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between px-7 pt-[22px] text-[11px] font-bold">
                <span>9:41</span>
                <BrandIcon size={18} className="rounded-[5px]" />
              </div>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={role}
                  initial={{ x: "100%", opacity: 0.4 }}
                  animate={{ x: 0, opacity: 1 }}
                  exit={{ x: "-35%", opacity: 0 }}
                  transition={{ type: "spring", stiffness: 260, damping: 30 }}
                  className="absolute inset-0 flex flex-col gap-3 px-4 pb-4 pt-14"
                >
                  <PhoneScreen role={role} />
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        </Reveal>
      </div>
    </section>
  );
}

/* --------------------------- phone screens --------------------------- */

function Head({ small, name, initials, color }: { small: string; name: string; initials: string; color: string }) {
  return (
    <div className="flex items-center justify-between">
      <div>
        <small className="block text-xs text-muted">{small}</small>
        <b className="text-[17px]">{name}</b>
      </div>
      <Avatar initials={initials} color={color} size={32} />
    </div>
  );
}
function HeroCard({ k, v, s }: { k: string; v: string; s: string }) {
  return (
    <div className="rounded-[18px] bg-linear-to-br from-brand to-accent p-4 text-white">
      <small className="text-xs opacity-85">{k}</small>
      <strong className="block text-[30px] font-extrabold tracking-tight">{v}</strong>
      <small className="text-xs opacity-85">{s}</small>
    </div>
  );
}
function Tiles({ items }: { items: [string, string][] }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {items.map(([e, l]) => (
        <motion.div whileHover={{ y: -3 }} key={l} className="rounded-2xl bg-white p-3 text-xs font-bold shadow-[0_6px_20px_-12px_rgb(0_0_0/0.2)]">
          <span className="mb-1 block text-xl">{e}</span>
          {l}
        </motion.div>
      ))}
    </div>
  );
}
function Rows({ items }: { items: [string, string, string?][] }) {
  return (
    <div className="rounded-[18px] bg-white p-4 shadow-[0_6px_20px_-12px_rgb(0_0_0/0.2)]">
      {items.map(([l, r, c]) => (
        <div key={l} className="flex items-center gap-2.5 border-b border-dashed border-line py-2 text-[12.5px] font-semibold last:border-0">
          {l}
          <b className="ml-auto" style={c ? { color: c } : undefined}>{r}</b>
        </div>
      ))}
    </div>
  );
}

function PhoneScreen({ role }: { role: Role }) {
  switch (role) {
    case "admin":
      return (
        <>
          <Head small="Admin dashboard" name="Your School" initials="PR" color="#2563eb" />
          <HeroCard k="Collected this month" v="৳8,42,500" s="▲ 18% vs November" />
          <Tiles items={[["👥", "1,240 students"], ["✅", "95% present"], ["🧾", "42 dues"], ["👩‍🏫", "58 staff"]]} />
          <Rows items={[["💰 Payroll for Dec", "Ready", "#16a34a"], ["📢 Notice sent", "1,240"], ["📊 Exam results", "Published"]]} />
        </>
      );
    case "teacher":
      return (
        <>
          <Head small="Good morning" name="Ms. Farzana" initials="FZ" color="#38bdf8" />
          <HeroCard k="Next class · 10:30 AM" v="Math · 8B" s="Room 204 · 42 students" />
          <Rows items={[["☑ Take attendance 8B", "Start →", "#2563eb"], ["✎ Class test marks", "12 left"], ["📚 Assignment due Thu", "28/42"]]} />
          <Tiles items={[["🗓", "5 classes today"], ["📝", "3 to review"]]} />
        </>
      );
    case "parent":
      return (
        <>
          <Head small="Parent app" name="Rafiq's guardian" initials="RA" color="#22c55e" />
          <HeroCard k="December tuition due" v="৳2,500" s="Due 10 Dec · tap to pay with bKash" />
          <Tiles items={[["✅", "Present today"], ["🏆", "GPA 4.83"]]} />
          <Rows items={[["📢 School closed 26 Dec", "New", "#38bdf8"], ["📄 Half-yearly report", "View"], ["👧 Switch to Nadia", "Class 3"]]} />
        </>
      );
    case "student":
      return (
        <>
          <Head small="Hi there 👋" name="Nusrat · Class 6" initials="NS" color="#f59e0b" />
          <HeroCard k="Today's MCQ practice" v="18 / 20" s="🔥 6-day streak" />
          <Rows items={[["🕘 9:00 · Bangla", "Room 101"], ["🕙 9:45 · English", "Room 101"], ["🕥 10:30 · Science", "Lab 2"]]} />
          <Tiles items={[["📚", "2 books due"], ["📝", "1 assignment"]]} />
        </>
      );
  }
}
