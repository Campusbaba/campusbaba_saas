"use client";

import {
  animate,
  motion,
  useInView,
  useMotionTemplate,
  useMotionValue,
  useScroll,
  useSpring,
  type HTMLMotionProps,
} from "motion/react";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { formatNum, useLang } from "@/lib/i18n";

/* ---------- Reveal: fade + rise when scrolled into view ---------- */
export function Reveal({
  children,
  delay = 0,
  y = 28,
  className,
  ...rest
}: { delay?: number; y?: number } & HTMLMotionProps<"div">) {
  return (
    <motion.div
      initial={{ opacity: 0, y, filter: "blur(6px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "0px 0px -60px 0px" }}
      transition={{ duration: 0.9, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/* ---------- Stagger container + item ---------- */
export const staggerParent = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08, delayChildren: 0.05 } },
};
export const staggerChild = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] as const } },
};

/* ---------- AnimatedNumber: tweens to `value` (counts up when first visible) ---------- */
export function AnimatedNumber({
  value,
  decimals = 0,
  duration = 0.8,
  className,
}: {
  value: number;
  decimals?: number;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const { lang } = useLang();
  const current = useRef(0);
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!inView) return;
    const controls = animate(current.current, value, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        current.current = v;
        setDisplay(v);
      },
    });
    return () => controls.stop();
  }, [value, inView, duration]);

  return (
    <span ref={ref} className={clsx("tabular-nums", className)}>
      {formatNum(display, lang, decimals)}
    </span>
  );
}

/* ---------- Magnetic: element drifts toward the cursor ---------- */
export function Magnetic({ children, strength = 0.25, className }: { children: React.ReactNode; strength?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const x = useSpring(0, { stiffness: 220, damping: 15, mass: 0.3 });
  const y = useSpring(0, { stiffness: 220, damping: 15, mass: 0.3 });
  return (
    <motion.div
      ref={ref}
      style={{ x, y }}
      className={clsx("inline-block", className)}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        x.set((e.clientX - r.left - r.width / 2) * strength);
        y.set((e.clientY - r.top - r.height / 2) * strength * 1.4);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </motion.div>
  );
}

/* ---------- Spotlight card: radial glow follows the cursor ---------- */
export function SpotlightCard({ children, className, color = "124 92 255" }: { children: React.ReactNode; className?: string; color?: string }) {
  const mx = useMotionValue(-400);
  const my = useMotionValue(-400);
  const bg = useMotionTemplate`radial-gradient(420px circle at ${mx}px ${my}px, rgb(${color} / 0.14), transparent 45%)`;
  return (
    <motion.div
      whileHover={{ y: -6 }}
      transition={{ type: "spring", stiffness: 300, damping: 24 }}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        mx.set(e.clientX - r.left);
        my.set(e.clientY - r.top);
      }}
      onPointerLeave={() => {
        mx.set(-400);
        my.set(-400);
      }}
      className={clsx("group relative overflow-hidden", className)}
    >
      <motion.div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: bg }} />
      {children}
    </motion.div>
  );
}

/* ---------- Scroll progress bar ---------- */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
  return (
    <motion.div
      style={{ scaleX }}
      className="fixed inset-x-0 top-0 z-[100] h-[3px] origin-left bg-linear-to-r from-violet via-pink to-lime"
    />
  );
}

/* ---------- Cursor glow (desktop only) ---------- */
export function CursorGlow() {
  const x = useSpring(-600, { stiffness: 150, damping: 25 });
  const y = useSpring(-600, { stiffness: 150, damping: 25 });
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const move = (e: PointerEvent) => {
      x.set(e.clientX - 250);
      y.set(e.clientY - 250);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [x, y]);
  return (
    <motion.div
      aria-hidden
      style={{ x, y }}
      className="pointer-events-none fixed left-0 top-0 z-0 hidden h-[500px] w-[500px] rounded-full bg-[radial-gradient(circle,rgb(124_92_255/0.12),transparent_60%)] md:block"
    />
  );
}

/* ---------- Section heading ---------- */
export function Eyebrow({ children, light }: { children: React.ReactNode; light?: boolean }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.12em] before:h-0.5 before:w-[18px] before:rounded before:bg-current",
        light ? "text-lime" : "text-violet",
      )}
    >
      {children}
    </span>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  sub,
  light,
  align = "center",
}: {
  eyebrow: string;
  title: React.ReactNode;
  sub?: string;
  light?: boolean;
  align?: "center" | "left";
}) {
  return (
    <Reveal className={clsx("mb-14 max-w-3xl", align === "center" && "mx-auto text-center")}>
      <Eyebrow light={light}>{eyebrow}</Eyebrow>
      <h2 className={clsx("mt-4 text-[clamp(32px,4.2vw,52px)] font-extrabold", light && "text-white")}>{title}</h2>
      {sub && <p className={clsx("mt-4 text-lg", light ? "text-white/60" : "text-muted")}>{sub}</p>}
    </Reveal>
  );
}
