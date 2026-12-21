"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { ArrowRight, Check, ClipboardCheck, MessageSquare, PenLine, Play, Table2, UserPlus, Wallet } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { SectionHeading, Reveal } from "@/components/ui/motion";
import { formatNum, useLang } from "@/lib/i18n";
import { DEMO_URL } from "@/lib/plans";
import { Avatar } from "./Hero";

type Key = "attendance" | "fees" | "exams" | "sms" | "routine" | "admission";

export function Features() {
  const { t } = useLang();
  const [tab, setTab] = useState<Key>("attendance");

  const tabs: { key: Key; icon: typeof Check; label: string }[] = [
    { key: "attendance", icon: ClipboardCheck, label: t("Attendance", "হাজিরা") },
    { key: "fees", icon: Wallet, label: t("Fees & bKash", "ফি ও বিকাশ") },
    { key: "exams", icon: PenLine, label: t("Exams & Results", "পরীক্ষা ও ফলাফল") },
    { key: "sms", icon: MessageSquare, label: t("Parent SMS", "অভিভাবক SMS") },
    { key: "routine", icon: Table2, label: t("Routines", "রুটিন") },
    { key: "admission", icon: UserPlus, label: t("Admissions", "ভর্তি") },
  ];

  const content: Record<Key, { title: string; before: string; after: string; list: string[] }> = {
    attendance: {
      title: t("Attendance in 20 seconds, not 10 minutes", "১০ মিনিট নয়, ২০ সেকেন্ডে হাজিরা"),
      before: t("Paper registers, roll calls and month-end tallies done by hand. Parents only hear about absences weeks later.", "কাগজের রেজিস্টার, রোল কল আর মাস শেষে হাতে হিসাব। অভিভাবকরা অনুপস্থিতির খবর পান সপ্তাহ পরে।"),
      after: t("Teachers tap once per student on their phone. Parents get an SMS the moment their child is marked absent.", "শিক্ষক ফোনে প্রতি শিক্ষার্থীর জন্য একবার ট্যাপ করেন। অনুপস্থিত হলেই অভিভাবক SMS পান।"),
      list: [t("One-tap present / absent / late", "এক ট্যাপে উপস্থিত / অনুপস্থিত / দেরি"), t("Automatic SMS to guardians of absentees", "অনুপস্থিতদের অভিভাবককে স্বয়ংক্রিয় SMS"), t("Monthly reports by class, section or student", "শ্রেণি, শাখা বা শিক্ষার্থী ভিত্তিক মাসিক রিপোর্ট")],
    },
    fees: {
      title: t("Fees collected while you sleep", "ঘুমের মধ্যেও ফি আদায়"),
      before: t("Long queues at the office, handwritten receipts, cash counting and a register of who owes what.", "অফিসে লম্বা লাইন, হাতে লেখা রসিদ, নগদ গোনা আর কার কত বাকি তার খাতা।"),
      after: t("Parents pay with bKash, Nagad or Rocket from home. Receipts, dues and reports update on their own.", "অভিভাবক ঘরে বসে বিকাশ, নগদ বা রকেটে পেমেন্ট করেন। রসিদ, বকেয়া ও রিপোর্ট নিজে থেকেই আপডেট হয়।"),
      list: [t("Automatic monthly invoices and due reminders", "স্বয়ংক্রিয় মাসিক ইনভয়েস ও বকেয়া রিমাইন্ডার"), t("Waivers, scholarships and late fines", "মওকুফ, বৃত্তি ও বিলম্ব জরিমানা"), t("Daily collection report in one click", "এক ক্লিকে দৈনিক আদায় রিপোর্ট")],
    },
    exams: {
      title: t("Results published in an afternoon", "এক বিকেলেই ফলাফল প্রকাশ"),
      before: t("Teachers hand in mark sheets, the office types them into Excel, someone works out GPA, and it all gets checked again.", "শিক্ষক নম্বরপত্র দেন, অফিস Excel-এ টাইপ করে, কেউ GPA হিসাব করে, তারপর আবার যাচাই।"),
      after: t("Teachers enter marks once. GPA, merit position and printable report cards are generated instantly.", "শিক্ষক একবার নম্বর দেন। GPA, মেধাক্রম আর প্রিন্টযোগ্য রিপোর্ট কার্ড সাথে সাথে তৈরি।"),
      list: [t("Custom grading systems and exam types", "নিজস্ব গ্রেডিং ও পরীক্ষার ধরন"), t("Online MCQ tests with automatic marking", "স্বয়ংক্রিয় মূল্যায়নসহ অনলাইন MCQ"), t("Bilingual report cards and tabulation sheets", "দ্বিভাষিক রিপোর্ট কার্ড ও টেবুলেশন শিট")],
    },
    sms: {
      title: t("Reach every parent in one click", "এক ক্লিকে সব অভিভাবকের কাছে"),
      before: t("Calls one by one, notices that never leave a school bag, and parents who say they were never told.", "একে একে ফোন, ব্যাগেই থেকে যাওয়া নোটিশ, আর অভিভাবকের অভিযোগ: জানানো হয়নি।"),
      after: t("Send a notice to the whole school, one class or only parents with dues, in Bangla or English.", "পুরো স্কুল, একটি শ্রেণি বা শুধু বকেয়াদারদের অভিভাবককে বাংলা বা ইংরেজিতে নোটিশ পাঠান।"),
      list: [t("Bulk SMS with Bangla Unicode", "বাংলা ইউনিকোডসহ বাল্ক SMS"), t("Templates for holidays, dues, results and events", "ছুটি, বকেয়া, ফলাফল ও ইভেন্টের টেমপ্লেট"), t("Delivery report for every message", "প্রতিটি বার্তার ডেলিভারি রিপোর্ট")],
    },
    routine: {
      title: t("Clash-free routines, built for you", "সংঘাতমুক্ত রুটিন, আপনার জন্য তৈরি"),
      before: t("Days spent juggling teachers, rooms and periods on paper, then starting over when someone is on leave.", "শিক্ষক, কক্ষ আর পিরিয়ড মেলাতে দিনের পর দিন, কেউ ছুটিতে গেলে আবার শুরু।"),
      after: t("Set your periods and subjects. CampusBaba flags clashes and lets you adjust in seconds.", "পিরিয়ড ও বিষয় দিন। CampusBaba সংঘাত দেখায়, আর সেকেন্ডেই বদলানো যায়।"),
      list: [t("Teacher and room clash detection", "শিক্ষক ও কক্ষ সংঘাত শনাক্তকরণ"), t("Substitute teacher planning", "বদলি শিক্ষক পরিকল্পনা"), t("Personal routine for every student and teacher", "প্রত্যেক শিক্ষার্থী ও শিক্ষকের নিজস্ব রুটিন")],
    },
    admission: {
      title: t("Admissions without the paperwork", "কাগজ ছাড়াই ভর্তি"),
      before: t("Printed forms, photocopies, manual ID numbers and a separate notebook for admission fees.", "ছাপানো ফর্ম, ফটোকপি, হাতে আইডি নম্বর আর ভর্তি ফির আলাদা খাতা।"),
      after: t("Share an online admission link. Applicants apply, pay and land in your dashboard for approval.", "অনলাইন ভর্তির লিংক শেয়ার করুন। আবেদন, পেমেন্ট শেষে সরাসরি আপনার ড্যাশবোর্ডে অনুমোদনের জন্য।"),
      list: [t("Custom online admission forms", "নিজস্ব অনলাইন ভর্তি ফর্ম"), t("Automatic student IDs and roll numbers", "স্বয়ংক্রিয় স্টুডেন্ট আইডি ও রোল নম্বর"), t("Admit cards and ID cards generated for you", "অ্যাডমিট ও আইডি কার্ড স্বয়ংক্রিয়ভাবে তৈরি")],
    },
  };
  const c = content[tab];

  return (
    <section id="features" className="relative py-24 md:py-28">
      <div className="container-x">
        <SectionHeading
          eyebrow={t("From day one", "প্রথম দিন থেকেই")}
          title={
            <>
              {t("Everything your office does by hand, ", "অফিসের হাতের সব কাজ, ")}
              <span className="text-gradient">{t("done for you.", "এখন স্বয়ংক্রিয়।")}</span>
            </>
          }
          sub={t("Pick a task to see how CampusBaba changes it. The demos are interactive.", "একটি কাজ বেছে নিন, দেখুন CampusBaba কীভাবে বদলে দেয়। ডেমোগুলো ইন্টারঅ্যাক্টিভ।")}
        />

        <Reveal>
          <div role="tablist" className="no-scrollbar mx-auto mb-9 flex w-fit max-w-full gap-1.5 overflow-x-auto rounded-full border border-line bg-white p-1.5 shadow-[0_10px_30px_-20px_rgb(0_0_0/0.2)]">
            {tabs.map(({ key, icon: Icon, label }) => (
              <button
                key={key}
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={clsx("relative flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-[14.5px] font-bold transition-colors", tab === key ? "text-white" : "text-muted hover:text-ink")}
              >
                {tab === key && <motion.span layoutId="feature-tab" className="absolute inset-0 rounded-full bg-ink" transition={{ type: "spring", stiffness: 380, damping: 30 }} />}
                <Icon size={15} className="relative" />
                <span className="relative">{label}</span>
              </button>
            ))}
          </div>
        </Reveal>

        <Reveal>
          <div className="grid items-center gap-10 rounded-[32px] border border-line bg-white p-6 shadow-soft md:p-11 lg:grid-cols-[1fr_1.05fr]">
            <AnimatePresence mode="wait">
              <motion.div
                key={tab}
                initial={{ opacity: 0, x: -24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 24 }}
                transition={{ duration: 0.35 }}
                className="min-w-0"
              >
                <h3 className="mb-6 text-[clamp(24px,2.6vw,30px)] font-extrabold">{c.title}</h3>
                <div className="mb-6 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl bg-[#fff4f4] p-4 text-[14.5px] text-red-900">
                    <span className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-wider opacity-70">{t("Before", "আগে")}</span>
                    {c.before}
                  </div>
                  <div className="rounded-2xl bg-[#f1ffe0] p-4 text-[14.5px] text-[#1f4d05]">
                    <span className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-wider opacity-70">{t("With CampusBaba", "CampusBaba দিয়ে")}</span>
                    {c.after}
                  </div>
                </div>
                <ul className="grid gap-2.5">
                  {c.list.map((li, i) => (
                    <motion.li key={li} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.07 }} className="flex items-start gap-3 font-semibold text-ink-2">
                      <span className="mt-0.5 grid h-[22px] w-[22px] flex-none place-items-center rounded-full bg-linear-to-br from-brand to-accent text-white">
                        <Check size={12} strokeWidth={3.5} />
                      </span>
                      {li}
                    </motion.li>
                  ))}
                </ul>
                <div className="mt-7">
                  <a href={DEMO_URL} target="_blank" rel="noopener noreferrer" className={buttonClass("outline")}>
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-tint text-brand">
                      <Play size={10} fill="currentColor" />
                    </span>
                    {t("Try live demo", "লাইভ ডেমো দেখুন")}
                    <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
                  </a>
                </div>
              </motion.div>
            </AnimatePresence>

            <div className="relative grid min-h-[380px] min-w-0 place-items-center overflow-hidden rounded-3xl bg-[radial-gradient(circle_at_20%_0%,#dbeafe,transparent_60%),radial-gradient(circle_at_100%_100%,#e0f2fe,transparent_55%),#f5f9ff] p-5 md:p-7">
              <AnimatePresence mode="wait">
                <motion.div
                  key={tab}
                  initial={{ opacity: 0, y: 30, scale: 0.95, rotate: -1.5 }}
                  animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
                  exit={{ opacity: 0, y: -20, scale: 0.97 }}
                  transition={{ type: "spring", stiffness: 260, damping: 26 }}
                  className="w-full max-w-[420px]"
                >
                  {tab === "attendance" && <AttendanceDemo />}
                  {tab === "fees" && <FeesDemo />}
                  {tab === "exams" && <ExamsDemo />}
                  {tab === "sms" && <SmsDemo />}
                  {tab === "routine" && <RoutineDemo />}
                  {tab === "admission" && <AdmissionDemo />}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------ demos ------------------------------ */

function MockCard({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-2.5 rounded-[18px] bg-white p-[18px] shadow-soft">{children}</div>;
}
function MockHead({ title, note }: { title: string; note: string }) {
  return (
    <div className="flex items-center justify-between text-[15px] font-extrabold">
      {title}
      <small className="text-xs font-semibold text-muted">{note}</small>
    </div>
  );
}

function AttendanceDemo() {
  const [rows, setRows] = useState([
    { n: "Arif Hossain", c: "#2563eb", p: true },
    { n: "Sadia Islam", c: "#ff8a65", p: true },
    { n: "Mahin Rahman", c: "#26c6da", p: false },
    { n: "Faria Akter", c: "#9ccc65", p: true },
  ]);
  const [sent, setSent] = useState(false);
  const absent = rows.filter((r) => !r.p).length;
  return (
    <MockCard>
      <MockHead title="Class 7 · Section A" note="Today, 9:05 AM" />
      {rows.map((r, i) => (
        <div key={r.n} className="flex items-center gap-2.5 rounded-xl bg-[#f8fafc] px-2.5 py-2 text-[13.5px] font-semibold">
          <Avatar initials={r.n.split(" ").map((w) => w[0]).join("")} color={r.c} />
          {r.n}
          <div className="ml-auto flex gap-1">
            {[true, false].map((val) => (
              <motion.button
                key={String(val)}
                whileTap={{ scale: 0.85 }}
                onClick={() => {
                  setSent(false);
                  setRows((rs) => rs.map((x, j) => (j === i ? { ...x, p: val } : x)));
                }}
                className={clsx(
                  "h-[26px] w-[30px] rounded-lg text-[11px] font-extrabold transition-colors",
                  r.p === val ? (val ? "bg-green-500 text-white" : "bg-red-500 text-white") : "bg-[#e2e8f0] text-muted",
                )}
              >
                {val ? "P" : "A"}
              </motion.button>
            ))}
          </div>
        </div>
      ))}
      <div className="flex items-center justify-between text-[13px] font-semibold text-muted">
        <span>
          Present: <b className="text-ink">{rows.length - absent}</b>/{rows.length}
        </span>
        <motion.button
          whileTap={{ scale: 0.95 }}
          onClick={() => setSent(true)}
          animate={{ backgroundColor: sent ? "#22c55e" : "#0f172a" }}
          className="rounded-[10px] px-3.5 py-2 text-[12.5px] font-bold text-white"
        >
          {sent ? `✓ ${absent} SMS sent` : "Submit & notify"}
        </motion.button>
      </div>
      <small className="text-[11.5px] text-muted">Try it: tap P or A</small>
    </MockCard>
  );
}

function FeesDemo() {
  const methods = [
    ["bKash", "var(--color-bkash)"],
    ["Nagad", "var(--color-nagad)"],
    ["Rocket", "var(--color-rocket)"],
  ];
  const [m, setM] = useState(0);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  return (
    <MockCard>
      <div className="text-center text-[15px] font-extrabold">Pay tuition · December</div>
      <div className="text-center text-[40px] font-extrabold tracking-tight">৳2,500</div>
      <div className="grid grid-cols-3 gap-2">
        {methods.map(([name, color], i) => (
          <button
            key={name}
            onClick={() => {
              setM(i);
              setState("idle");
            }}
            className="relative rounded-xl border-2 border-line px-1.5 py-3 text-[13px] font-extrabold transition-colors"
            style={m === i ? { borderColor: color, color } : undefined}
          >
            {m === i && <motion.span layoutId="mfs-sel" className="absolute inset-0 rounded-[10px] opacity-10" style={{ background: color }} />}
            {name}
          </button>
        ))}
      </div>
      <motion.button
        whileTap={{ scale: 0.97 }}
        onClick={() => {
          setState("busy");
          setTimeout(() => setState("done"), 1000);
        }}
        animate={{ backgroundColor: state === "done" ? "#22c55e" : "#2563eb" }}
        className="rounded-full py-3 font-bold text-white"
      >
        <AnimatePresence mode="wait">
          <motion.span key={state} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="block">
            {state === "idle" && `Pay with ${methods[m][0]}`}
            {state === "busy" && "Processing…"}
            {state === "done" && "✓ Paid · Receipt #CB-20931"}
          </motion.span>
        </AnimatePresence>
      </motion.button>
      <small className="text-center text-[11.5px] text-muted">The receipt is sent by SMS right away</small>
    </MockCard>
  );
}

function ExamsDemo() {
  const rows: [string, number, string, string][] = [
    ["Nafis Karim", 842, "5.00", "bg-green-100 text-green-700"],
    ["Tasnia Haque", 815, "5.00", "bg-green-100 text-green-700"],
    ["Rakib Uddin", 731, "4.50", "bg-sky-100 text-sky-700"],
    ["Jannat Ara", 688, "4.00", "bg-sky-100 text-sky-700"],
    ["Shuvo Das", 590, "3.50", "bg-amber-100 text-amber-700"],
  ];
  return (
    <MockCard>
      <MockHead title="Half-yearly · Class 9" note="Auto-calculated" />
      <table className="w-full text-[13px]">
        <thead>
          <tr className="border-b border-line text-left text-[11.5px] text-muted">
            <th className="p-1.5 font-bold">Student</th>
            <th className="p-1.5 font-bold">Total</th>
            <th className="p-1.5 font-bold">GPA</th>
            <th className="p-1.5 font-bold">Pos.</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([n, total, gpa, cls], i) => (
            <motion.tr key={n} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.08 }} className="border-b border-dashed border-line font-semibold">
              <td className="p-1.5 py-2">{n}</td>
              <td className="p-1.5">{total}</td>
              <td className="p-1.5">
                <span className={`rounded-lg px-2 py-0.5 text-xs font-extrabold ${cls}`}>{gpa}</span>
              </td>
              <td className="p-1.5">#{i + 1}</td>
            </motion.tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center justify-between text-[13px] font-semibold text-muted">
        <span>
          Published to <b className="text-ink">186</b> parents
        </span>
        <span className="rounded-[10px] bg-ink px-3.5 py-2 text-[12.5px] font-bold text-white">Print cards</span>
      </div>
    </MockCard>
  );
}

function SmsDemo() {
  const msg = "প্রিয় অভিভাবক, আগামীকাল (২৬ ডিসেম্বর) বিদ্যালয় বন্ধ থাকবে। — CampusBaba High School";
  const [n, setN] = useState(0);
  const [delivered, setDelivered] = useState(0);
  useEffect(() => {
    if (n < msg.length) {
      const id = setTimeout(() => setN(n + 1), 32);
      return () => clearTimeout(id);
    }
    const id = setInterval(() => setDelivered((d) => Math.min(1238, d + 47)), 40);
    return () => clearInterval(id);
  }, [n, msg.length]);
  return (
    <MockCard>
      <MockHead title="To: All guardians · 1,240" note="SMS" />
      <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-brand px-3.5 py-2.5 font-bn text-[14px] text-white">
        {msg.slice(0, n)}
        {n < msg.length && <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-white align-middle" />}
      </div>
      <AnimatePresence>
        {n >= msg.length && (
          <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="w-fit rounded-2xl rounded-bl-sm bg-tint px-3.5 py-2.5 text-[13px] font-semibold">
            ✓ Delivered to {formatNum(delivered)} parents
          </motion.div>
        )}
      </AnimatePresence>
      <div className="flex items-center justify-between text-[13px] font-semibold text-muted">
        <span>
          Delivered: <b className="text-ink tabular-nums">{formatNum(delivered)}</b>
        </span>
        <span className="flex items-center gap-1.5 text-green-600">
          <span className="h-2 w-2 animate-pulse rounded-full bg-green-500" /> Live
        </span>
      </div>
    </MockCard>
  );
}

function RoutineDemo() {
  const subjects: [string, string][] = [
    ["Bangla", "#2563eb"],
    ["English", "#38bdf8"],
    ["Math", "#22c55e"],
    ["Science", "#f59e0b"],
    ["ICT", "#06b6d4"],
    ["Religion", "#8b5cf6"],
  ];
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu"];
  const times = ["9:00", "9:45", "10:30", "11:30"];
  const [grid, setGrid] = useState(() => times.map((_, r) => days.map((_, c) => (r * 5 + c) * 7 % subjects.length)));
  return (
    <MockCard>
      <MockHead title="Class 6 · Weekly routine" note="0 clashes ✓" />
      <div className="grid grid-cols-[46px_repeat(5,1fr)] gap-1 text-[11px] font-bold">
        <div />
        {days.map((d) => (
          <div key={d} className="py-1 text-center text-muted">{d}</div>
        ))}
        {times.map((tm, r) => (
          <div key={tm} className="contents">
            <div className="py-2 text-muted">{tm}</div>
            {days.map((d, c) => {
              const [name, color] = subjects[grid[r][c]];
              return (
                <motion.button
                  key={d}
                  layout
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ delay: (r * 5 + c) * 0.025 }}
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.9 }}
                  onClick={() => setGrid((g) => g.map((row, ri) => row.map((v, ci) => (ri === r && ci === c ? (v + 1) % subjects.length : v))))}
                  className="truncate rounded-lg px-0.5 py-2 text-center text-white"
                  style={{ background: color }}
                >
                  {name}
                </motion.button>
              );
            })}
          </div>
        ))}
      </div>
      <small className="text-[11.5px] text-muted">Try it: tap a period to change the subject</small>
    </MockCard>
  );
}

function AdmissionDemo() {
  const fields: [string, string][] = [
    ["Student name", "Ayesha Siddika"],
    ["Applying for", "Class 6"],
    ["Guardian mobile", "01712-345678"],
  ];
  const [typed, setTyped] = useState<number[]>(fields.map(() => 0));
  useEffect(() => {
    const idx = typed.findIndex((n, i) => n < fields[i][1].length);
    if (idx === -1) return;
    const id = setTimeout(() => setTyped((tt) => tt.map((n, i) => (i === idx ? n + 1 : n))), typed[idx] === 0 ? 350 : 45);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed]);
  const done = typed.every((n, i) => n >= fields[i][1].length);
  return (
    <MockCard>
      <MockHead title="Online admission 2027" note={done ? "Step 3 of 3" : "Step 2 of 3"} />
      <div className="flex gap-1.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-1.5 flex-1 overflow-hidden rounded bg-line">
            <motion.div initial={{ width: 0 }} animate={{ width: i < 2 || done ? "100%" : "0%" }} transition={{ duration: 0.6, delay: i * 0.1 }} className="h-full bg-linear-to-r from-brand to-accent" />
          </div>
        ))}
      </div>
      {fields.map(([label, value], i) => (
        <div key={label} className={clsx("rounded-[10px] border-[1.5px] px-3 py-2 text-[13px] transition-colors", typed[i] > 0 ? "border-brand" : "border-line")}>
          <small className="block text-[10.5px] font-bold text-muted">{label}</small>
          <span className="font-semibold">{value.slice(0, typed[i]) || "\u00a0"}</span>
        </div>
      ))}
      <motion.div animate={{ opacity: done ? 1 : 0.5 }} className="rounded-full bg-linear-to-br from-brand to-brand-deep py-3 text-center font-bold text-white">
        Continue to payment →
      </motion.div>
    </MockCard>
  );
}
