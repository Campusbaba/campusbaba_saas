"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import clsx from "clsx";
import { Plus } from "lucide-react";
import { Eyebrow, Reveal } from "@/components/ui/motion";
import { formatNum, useLang } from "@/lib/i18n";

export function Faq({ trialDays, perStudentFee }: { trialDays: number; perStudentFee: number }) {
  const { t } = useLang();
  const [open, setOpen] = useState(0);

  const items: [string, string][] = [
    [
      t("Do I need to install anything?", "কিছু ইনস্টল করতে হবে?"),
      t("No. CampusBaba runs in any browser on a computer, tablet or phone. Teachers, parents and students can also add it to their phone's home screen like an app.", "না। CampusBaba যেকোনো ব্রাউজারে কম্পিউটার, ট্যাবলেট বা ফোনে চলে। শিক্ষক, অভিভাবক ও শিক্ষার্থীরা ফোনের হোম স্ক্রিনে অ্যাপের মতো যোগ করতে পারেন।"),
    ],
    [
      t("How does the free trial work?", "ফ্রি ট্রায়াল কীভাবে কাজ করে?"),
      t(`Pick any plan when you sign up and use everything free for ${trialDays} days. No payment is needed today. When the trial ends, renew from your billing page by bKash or bank transfer.`, `সাইন আপের সময় যেকোনো প্ল্যান নিন এবং ${formatNum(trialDays, "bn")} দিন সব ফ্রি ব্যবহার করুন। আজ কোনো পেমেন্ট লাগবে না। ট্রায়াল শেষে বিলিং পেজ থেকে বিকাশ বা ব্যাংকে রিনিউ করুন।`),
    ],
    [
      t("How does per-student pricing work?", "প্রতি শিক্ষার্থী মূল্য কীভাবে কাজ করে?"),
      t(`On per-student plans you pay ৳${perStudentFee} a month for each active student, so a small institution pays little and the bill grows only as you grow. Fixed plans charge one monthly price up to their student limit.`, `প্রতি শিক্ষার্থী প্ল্যানে প্রতিটি সক্রিয় শিক্ষার্থীর জন্য মাসে ৳${formatNum(perStudentFee, "bn")}। ছোট প্রতিষ্ঠানের খরচ কম, বড় হলে তবেই বাড়ে। নির্দিষ্ট প্ল্যানে শিক্ষার্থী সীমা পর্যন্ত একটি মাসিক মূল্য।`),
    ],
    [
      t("Do parents pay anything?", "অভিভাবকদের কি কিছু দিতে হয়?"),
      t("No. The parent portal is free on every plan, and one guardian can follow several children with a single login.", "না। প্রতিটি প্ল্যানে অভিভাবক পোর্টাল ফ্রি, এবং একজন অভিভাবক এক লগইনেই একাধিক সন্তানের খবর রাখতে পারেন।"),
    ],
    [
      t("How do bKash and Nagad fee payments work?", "বিকাশ ও নগদে ফি পেমেন্ট কীভাবে হয়?"),
      t("Parents and students pay from their app. Each payment is matched to the student's invoice automatically and a receipt is sent at once.", "অভিভাবক ও শিক্ষার্থীরা অ্যাপ থেকে পেমেন্ট করেন। প্রতিটি পেমেন্ট স্বয়ংক্রিয়ভাবে ইনভয়েসের সাথে মেলে এবং সাথে সাথে রসিদ যায়।"),
    ],
    [
      t("Can I bring my existing data?", "আগের ডেটা আনা যাবে?"),
      t("Yes. Use the bulk import to upload your student list from Excel and map each column. You can start with just names and classes.", "হ্যাঁ। বাল্ক ইমপোর্ট দিয়ে Excel থেকে শিক্ষার্থী তালিকা আপলোড করে কলাম মিলিয়ে নিন। শুধু নাম ও শ্রেণি দিয়েও শুরু করা যায়।"),
    ],
    [
      t("Is our data safe?", "আমাদের ডেটা কি নিরাপদ?"),
      t("Each institution's data is kept separate from every other institution, and every user sees only what their role allows.", "প্রতিটি প্রতিষ্ঠানের ডেটা অন্যদের থেকে আলাদা রাখা হয়, এবং প্রত্যেক ব্যবহারকারী শুধু তার ভূমিকা অনুযায়ী দেখতে পান।"),
    ],
  ];

  return (
    <section id="faq" className="relative bg-linear-to-b from-paper via-tint to-paper py-24 md:py-28">
      <div className="container-x grid items-start gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <Reveal className="lg:sticky lg:top-28">
          <Eyebrow>{t("Questions", "প্রশ্ন")}</Eyebrow>
          <h2 className="mb-4 mt-4 text-[clamp(32px,4.2vw,52px)] font-extrabold">{t("Frequently asked.", "সাধারণ জিজ্ঞাসা।")}</h2>
          <p className="text-muted">
            {t("Can't find your answer? ", "উত্তর পাননি? ")}
            <a href="#contact" className="font-bold text-violet hover:underline">
              {t("Talk to us", "আমাদের সাথে কথা বলুন")}
            </a>
            .
          </p>
        </Reveal>

        <Reveal className="grid gap-3">
          {items.map(([q, a], i) => {
            const isOpen = open === i;
            return (
              <motion.div
                key={i}
                layout
                className={clsx("overflow-hidden rounded-[18px] border bg-white transition-[border-color,box-shadow] duration-300", isOpen ? "border-violet/40 shadow-[0_10px_30px_-18px_rgb(124_92_255/0.5)]" : "border-line")}
              >
                <button onClick={() => setOpen(isOpen ? -1 : i)} aria-expanded={isOpen} className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left text-[17px] font-bold">
                  {q}
                  <motion.span
                    animate={{ rotate: isOpen ? 45 : 0, backgroundColor: isOpen ? "#7c5cff" : "#f3f0ff", color: isOpen ? "#fff" : "#7c5cff" }}
                    className="grid h-[30px] w-[30px] flex-none place-items-center rounded-full"
                  >
                    <Plus size={18} />
                  </motion.span>
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35 }}>
                      <p className="px-6 pb-6 text-muted">{a}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </Reveal>
      </div>
    </section>
  );
}
