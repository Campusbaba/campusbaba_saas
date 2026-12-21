"use client";

import { animate, motion, useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Languages, ShieldCheck, Smartphone, Upload, Wifi } from "lucide-react";
import { SectionHeading, SpotlightCard, staggerChild, staggerParent } from "@/components/ui/motion";
import { formatNum, useLang } from "@/lib/i18n";

export function BuiltForBD() {
  const { t } = useLang();
  return (
    <section className="relative py-24 md:py-28">
      <div className="container-x">
        <SectionHeading
          eyebrow={t("Built for Bangladesh", "বাংলাদেশের জন্য তৈরি")}
          title={
            <>
              {t("Small details that make ", "ছোট ছোট বিষয়, ")}
              <span className="text-gradient">{t("a big difference.", "বড় পরিবর্তন।")}</span>
            </>
          }
        />
        <motion.div variants={staggerParent} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-80px" }} className="grid gap-[18px] md:grid-cols-3">
          <motion.div variants={staggerChild} className="md:col-span-2">
            <Card icon={<Smartphone />} title={t("bKash, Nagad & Rocket built in", "বিকাশ, নগদ ও রকেট বিল্ট-ইন")} desc={t("Parents pay from their phones. Payments are matched to students automatically and receipts go out by SMS.", "অভিভাবক ফোন থেকেই পেমেন্ট করেন। পেমেন্ট স্বয়ংক্রিয়ভাবে শিক্ষার্থীর সাথে মেলে, রসিদ যায় SMS-এ।")}>
              <div className="mt-6 flex flex-wrap gap-2.5">
                {[["bKash", "#e2136e"], ["Nagad", "#f6921e"], ["Rocket", "#8c3494"], ["Bank", "#1a73e8"]].map(([n, c], i) => (
                  <motion.span
                    key={n}
                    initial={{ opacity: 0, y: 14 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: 0.3 + i * 0.08, type: "spring", stiffness: 300, damping: 18 }}
                    whileHover={{ y: -4, rotate: -3, backgroundColor: c, color: "#fff" }}
                    className="cursor-default rounded-xl border-[1.5px] px-[18px] py-2.5 font-extrabold"
                    style={{ color: c, borderColor: `${c}40`, backgroundColor: `${c}12` }}
                  >
                    {n}
                  </motion.span>
                ))}
              </div>
            </Card>
          </motion.div>
          <motion.div variants={staggerChild}>
            <Card icon={<Languages />} title={t("Fully bilingual", "সম্পূর্ণ দ্বিভাষিক")} desc={t("Switch any screen between Bangla and English. Try the toggle at the top of this page.", "যেকোনো স্ক্রিন বাংলা ও ইংরেজিতে বদলান। এই পেজের উপরের টগলটি চেষ্টা করুন।")} />
          </motion.div>
          <motion.div variants={staggerChild}>
            <Card icon={<Wifi />} title={t("Light on data", "কম ডেটায় চলে")} desc={t("Fast pages that work on everyday mobile connections and budget Android phones.", "সাধারণ মোবাইল ইন্টারনেট ও কম দামের অ্যান্ড্রয়েড ফোনেও দ্রুত চলে।")} />
          </motion.div>
          <motion.div variants={staggerChild}>
            <Card icon={<ShieldCheck />} title={t("Your data stays yours", "আপনার ডেটা আপনারই")} desc={t("Each institution's data is isolated, with role-based access for every user.", "প্রতিটি প্রতিষ্ঠানের ডেটা আলাদা, প্রত্যেক ব্যবহারকারীর জন্য ভূমিকাভিত্তিক অ্যাক্সেস।")} />
          </motion.div>
          <motion.div variants={staggerChild}>
            <Card icon={<Upload />} title={t("Bring your Excel sheets", "আপনার Excel শিট আনুন")} desc={t("Upload your existing student list and map the columns. No retyping.", "বর্তমান শিক্ষার্থী তালিকা আপলোড করে কলাম মিলিয়ে নিন। আবার টাইপ নয়।")}>
              <ImportDemo />
            </Card>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}

function Card({ icon, title, desc, children }: { icon: React.ReactNode; title: string; desc: string; children?: React.ReactNode }) {
  return (
    <SpotlightCard className="h-full rounded-[26px] border border-line bg-white p-7 transition-shadow hover:shadow-soft md:p-8">
      <motion.div whileHover={{ rotate: [0, -12, 10, 0], scale: 1.08 }} transition={{ duration: 0.5 }} className="mb-[18px] grid h-14 w-14 place-items-center rounded-2xl bg-tint text-violet">
        {icon}
      </motion.div>
      <h3 className="mb-2 text-[21px] font-extrabold">{title}</h3>
      <p className="text-muted">{desc}</p>
      {children}
    </SpotlightCard>
  );
}

function ImportDemo() {
  const { lang, t } = useLang();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true });
  const [p, setP] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const c = animate(0, 1, { duration: 2.4, delay: 0.3, ease: [0.22, 1, 0.36, 1], onUpdate: setP });
    return () => c.stop();
  }, [inView]);
  return (
    <div ref={ref} className="mt-5 grid gap-2.5 text-[13px] font-bold">
      <div className="flex items-center justify-between">
        <span className="rounded-[10px] bg-green-50 px-3 py-1.5 text-green-700">students.xlsx</span>
        <span className="text-muted">
          <b className="text-ink tabular-nums">{formatNum(p * 1240, lang)}</b> {t("imported", "ইমপোর্ট")}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-tint">
        <div className="h-full rounded-full bg-linear-to-r from-violet to-lime" style={{ width: `${p * 100}%` }} />
      </div>
    </div>
  );
}
