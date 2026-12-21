"use client";

import { motion, useScroll, useSpring, useTransform } from "motion/react";
import { useEffect, useRef, useState } from "react";
import {
  BookMarked, Bus, Building2, CalendarDays, ClipboardCheck, FileText, GraduationCap, Landmark,
  Layers, MessageSquare, Receipt, Upload, Users, Wallet,
} from "lucide-react";
import { Eyebrow } from "@/components/ui/motion";
import { useLang } from "@/lib/i18n";

/**
 * Sticky section: vertical scrolling drives the card row horizontally.
 * Modules mirror the admin areas in campusBaba_ui/src/app/(admin)/admin.
 */
export function ModulesScroller() {
  const { t } = useLang();
  const target = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [distance, setDistance] = useState(0);

  useEffect(() => {
    const measure = () => {
      // Below md the row is a normal swipeable scroller, so no scroll-driven offset.
      if (window.innerWidth < 768) return setDistance(0);
      if (track.current) setDistance(Math.max(0, track.current.scrollWidth - window.innerWidth + 48));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const { scrollYProgress } = useScroll({ target, offset: ["start start", "end end"] });
  const smooth = useSpring(scrollYProgress, { stiffness: 90, damping: 24, mass: 0.4 });
  const x = useTransform(smooth, [0, 1], [0, -distance]);
  const barScale = useTransform(smooth, [0, 1], [0.04, 1]);

  const modules = [
    { icon: Users, c: "#2563eb", title: t("Students & Guardians", "শিক্ষার্থী ও অভিভাবক"), desc: t("Profiles, documents, siblings and guardian logins.", "প্রোফাইল, ডকুমেন্ট, ভাইবোন ও অভিভাবক লগইন।") },
    { icon: ClipboardCheck, c: "#22c55e", title: t("Attendance", "হাজিরা"), desc: t("Students and staff, with absence SMS.", "শিক্ষার্থী ও স্টাফ, অনুপস্থিতির SMS সহ।") },
    { icon: Wallet, c: "#e2136e", title: t("Fees & MFS payments", "ফি ও MFS পেমেন্ট"), desc: t("Invoices, waivers, bKash, Nagad and Rocket.", "ইনভয়েস, মওকুফ, বিকাশ, নগদ ও রকেট।") },
    { icon: GraduationCap, c: "#f59e0b", title: t("Exams & Results", "পরীক্ষা ও ফলাফল"), desc: t("Marks, GPA, merit lists and report cards.", "নম্বর, GPA, মেধাতালিকা ও রিপোর্ট কার্ড।") },
    { icon: CalendarDays, c: "#06b6d4", title: t("Routines", "রুটিন"), desc: t("Class and exam routines without clashes.", "সংঘাতমুক্ত ক্লাস ও পরীক্ষার রুটিন।") },
    { icon: MessageSquare, c: "#38bdf8", title: t("SMS & Notices", "SMS ও নোটিশ"), desc: t("Bulk Bangla SMS and a notice board.", "বাংলায় বাল্ক SMS ও নোটিশ বোর্ড।") },
    { icon: Layers, c: "#8b5cf6", title: t("Coaching batches", "কোচিং ব্যাচ"), desc: t("Batches, courses and course-based fees.", "ব্যাচ, কোর্স ও কোর্সভিত্তিক ফি।") },
    { icon: Landmark, c: "#0ea5e9", title: t("HR & Payroll", "এইচআর ও বেতন"), desc: t("Staff records, leave and monthly salary.", "স্টাফ রেকর্ড, ছুটি ও মাসিক বেতন।") },
    { icon: Receipt, c: "#ef4444", title: t("Expenses", "খরচ"), desc: t("Track spending next to fee income.", "ফি আয়ের পাশে খরচের হিসাব।") },
    { icon: BookMarked, c: "#14b8a6", title: t("Library", "লাইব্রেরি"), desc: t("Catalogue, issue, return and fines.", "ক্যাটালগ, ইস্যু, ফেরত ও জরিমানা।") },
    { icon: Bus, c: "#f97316", title: t("Transport & Hostel", "পরিবহন ও হোস্টেল"), desc: t("Routes, seats, rooms and charges.", "রুট, সিট, রুম ও চার্জ।") },
    { icon: FileText, c: "#64748b", title: t("Documents & Reports", "ডকুমেন্ট ও রিপোর্ট"), desc: t("Certificates, ID cards and finance reports.", "সার্টিফিকেট, আইডি কার্ড ও আর্থিক রিপোর্ট।") },
    { icon: Upload, c: "#84cc16", title: t("Bulk import", "বাল্ক ইমপোর্ট"), desc: t("Bring your Excel sheets in minutes.", "মিনিটেই আপনার Excel শিট আনুন।") },
    { icon: Building2, c: "#a855f7", title: t("Departments & Classrooms", "বিভাগ ও শ্রেণিকক্ষ"), desc: t("Structure for colleges and big campuses.", "কলেজ ও বড় ক্যাম্পাসের কাঠামো।") },
  ];

  return (
    <section ref={target} className="relative h-[300vh] max-md:h-auto">
      <div className="sticky top-0 flex h-screen flex-col justify-center overflow-hidden max-md:static max-md:h-auto max-md:py-24">
        <div className="container-x mb-10 flex flex-wrap items-end justify-between gap-6">
          <div>
            <Eyebrow>{t("Everything in one place", "সব এক জায়গায়")}</Eyebrow>
            <h2 className="mt-4 max-w-2xl text-[clamp(32px,4.2vw,52px)] font-extrabold">
              {t("14 modules. ", "১৪টি মডিউল। ")}
              <span className="text-gradient">{t("One login.", "এক লগইন।")}</span>
            </h2>
          </div>
          <div className="hidden w-56 md:block">
            <div className="h-1.5 overflow-hidden rounded-full bg-line">
              <motion.div style={{ scaleX: barScale }} className="h-full origin-left rounded-full bg-linear-to-r from-brand to-accent" />
            </div>
            <p className="mt-2 text-right text-sm font-semibold text-muted">{t("Keep scrolling →", "স্ক্রল করুন →")}</p>
          </div>
        </div>

        <motion.div
          ref={track}
          style={{ x }}
          className="flex gap-5 px-5 max-md:no-scrollbar max-md:snap-x max-md:snap-mandatory max-md:overflow-x-auto md:pl-[max(20px,calc((100vw-1200px)/2))]"
        >
          {modules.map((m, i) => (
            <motion.article
              key={m.title}
              whileHover={{ y: -10, rotate: i % 2 ? 1 : -1 }}
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
              className="relative flex h-[300px] w-[270px] flex-none snap-start flex-col overflow-hidden rounded-[28px] border border-line bg-white p-7 shadow-[0_20px_50px_-30px_rgb(30_58_138/0.35)]"
            >
              <div aria-hidden className="absolute -right-10 -top-10 h-36 w-36 rounded-full opacity-15 blur-2xl" style={{ background: m.c }} />
              <span className="grid h-14 w-14 place-items-center rounded-2xl text-white" style={{ background: m.c }}>
                <m.icon size={26} />
              </span>
              <span className="mt-auto text-sm font-bold text-muted">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="mt-1 text-[22px] font-extrabold">{m.title}</h3>
              <p className="mt-2 text-[15px] text-muted">{m.desc}</p>
            </motion.article>
          ))}
        </motion.div>
      </div>
    </section>
  );
}
