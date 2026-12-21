"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

export type Lang = "en" | "bn";

interface LangCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** Pick the string for the current language. */
  t: (en: string, bn: string) => string;
}

const Ctx = createContext<LangCtx | null>(null);

export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    const saved = localStorage.getItem("cb-lang");
    if (saved === "bn" || saved === "en") setLangState(saved);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    localStorage.setItem("cb-lang", l);
  }, []);

  const t = useCallback((en: string, bn: string) => (lang === "bn" ? bn : en), [lang]);

  return <Ctx.Provider value={{ lang, setLang, t }}>{children}</Ctx.Provider>;
}

export function useLang() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useLang must be used inside <LangProvider>");
  return ctx;
}

const bnDigits = "০১২৩৪৫৬৭৮৯";
/** Format a number with lakh-style grouping (8,42,500), in Bangla digits when lang is bn. */
export function formatNum(n: number, lang: Lang = "en", decimals = 0): string {
  const s = n.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return lang === "bn" ? s.replace(/\d/g, (d) => bnDigits[Number(d)]) : s;
}
