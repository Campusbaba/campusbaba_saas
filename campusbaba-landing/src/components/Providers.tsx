"use client";

import { ReactLenis } from "lenis/react";
import { MotionConfig } from "motion/react";
import { LangProvider } from "@/lib/i18n";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <LangProvider>
      {/* reducedMotion="user" makes every motion component respect the OS setting */}
      <MotionConfig reducedMotion="user" transition={{ ease: [0.22, 1, 0.36, 1] }}>
        <ReactLenis root options={{ lerp: 0.09, anchors: { offset: -80 }, autoRaf: true }} />
        {children}
      </MotionConfig>
    </LangProvider>
  );
}
