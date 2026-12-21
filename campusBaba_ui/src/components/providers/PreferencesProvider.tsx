"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";
import { THEME_IDS, DEFAULT_THEME, isDarkTheme } from "@/lib/themes";

export type UiDensity = "compact" | "comfortable" | "spacious";
export type UiFontFamily = "sans" | "system" | "mono";
export type NumberFormatMode = "bd_lakh" | "standard";

export interface UiPreferences {
  fontSize: number; // 12 - 22 px
  density: UiDensity;
  fontFamily: UiFontFamily;
  reducedMotion: boolean;
  highContrast: boolean;
  sidebarDefaultCollapsed: boolean;
  notifySounds: boolean;
  showNoticePopups: boolean;
  numberFormat: NumberFormatMode;
  banglaDigits: boolean;
  tablePageSize: 10 | 20 | 50 | 100;
}

export const DEFAULT_PREFERENCES: UiPreferences = {
  fontSize: 16,
  density: "comfortable",
  fontFamily: "sans",
  reducedMotion: false,
  highContrast: false,
  sidebarDefaultCollapsed: false,
  notifySounds: true,
  showNoticePopups: true,
  numberFormat: "bd_lakh",
  banglaDigits: false,
  tablePageSize: 20,
};

const STORAGE_KEY = "campusbaba_ui_preferences_v1";

interface PreferencesContextValue {
  prefs: UiPreferences;
  updatePrefs: (patch: Partial<UiPreferences>) => void;
  resetPrefs: () => void;
}

const PreferencesContext = createContext<PreferencesContextValue>({
  prefs: DEFAULT_PREFERENCES,
  updatePrefs: () => {},
  resetPrefs: () => {},
});

function applyDomPreferences(prefs: UiPreferences) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.fontSize = `${Math.min(22, Math.max(12, prefs.fontSize))}px`;
  root.setAttribute("data-density", prefs.density);
  root.setAttribute("data-font-family", prefs.fontFamily);
  if (prefs.reducedMotion) {
    root.setAttribute("data-reduce-motion", "true");
  } else {
    root.removeAttribute("data-reduce-motion");
  }
  if (prefs.highContrast) {
    root.setAttribute("data-high-contrast", "true");
  } else {
    root.removeAttribute("data-high-contrast");
  }
}

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<UiPreferences>(DEFAULT_PREFERENCES);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const merged = { ...DEFAULT_PREFERENCES, ...parsed };
        setPrefs(merged);
        applyDomPreferences(merged);
        return;
      }
    } catch {
      // ignore malformed storage
    }
    applyDomPreferences(DEFAULT_PREFERENCES);
  }, []);

  const updatePrefs = (patch: Partial<UiPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      applyDomPreferences(next);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const resetPrefs = () => {
    setPrefs(DEFAULT_PREFERENCES);
    applyDomPreferences(DEFAULT_PREFERENCES);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  return (
    <NextThemesProvider
      attribute="data-theme"
      themes={THEME_IDS}
      defaultTheme={DEFAULT_THEME}
      enableSystem={false}
      disableTransitionOnChange
    >
      <LegacyThemeMigration />
      <PreferencesContext.Provider value={{ prefs, updatePrefs, resetPrefs }}>
        {children}
      </PreferencesContext.Provider>
    </NextThemesProvider>
  );
}

export function usePreferences() {
  return useContext(PreferencesContext);
}

/** Older builds stored "light" / "dark" / "system"; map them onto the new theme set once. */
function LegacyThemeMigration() {
  const { theme, setTheme } = useTheme();
  useEffect(() => {
    if (!theme || THEME_IDS.includes(theme)) return;
    const prefersDark = typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
    setTheme(theme === "dark" || (theme === "system" && prefersDark) ? "midnight" : DEFAULT_THEME);
  }, [theme, setTheme]);
  return null;
}

/** Current theme plus whether it is dark (for libraries that need a light/dark switch, e.g. toasts). */
export function useAppTheme() {
  const { theme, setTheme } = useTheme();
  const id = theme && THEME_IDS.includes(theme) ? theme : DEFAULT_THEME;
  return { theme: id, setTheme, isDark: isDarkTheme(id) };
}
