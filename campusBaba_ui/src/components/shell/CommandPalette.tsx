"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { Dialog as DialogPrimitive } from "radix-ui";
import { ArrowRight, CornerDownLeft, Languages, Palette, Search } from "lucide-react";
import { portalOf } from "@/config/navigation";
import { usePortalNav } from "./usePortalNav";
import { APP_THEMES } from "@/lib/themes";
import { useAppTheme } from "@/components/providers/PreferencesProvider";
import { cn } from "@/lib/utils";

interface Command {
  id: string;
  label: string;
  group: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  keywords: string;
  run: () => void;
}

/** Ctrl/⌘ + K: jump to any page you can access, switch theme or language. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const { t, i18n } = useTranslation();
  const sections = usePortalNav(portalOf(pathname));
  const { setTheme } = useAppTheme();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const commands = useMemo<Command[]>(() => {
    const nav: Command[] = sections.flatMap((s) =>
      s.items.map((i) => {
        const label = i.i18n ? t(i.i18n, i.label) : i.label;
        return { id: i.href, label, group: s.label, hint: s.label, icon: i.icon, keywords: `${label} ${i.label} ${s.label} ${i.keywords || ""}`.toLowerCase(), run: () => router.push(i.href) };
      })
    );
    const themes: Command[] = APP_THEMES.map((th) => ({
      id: `theme:${th.id}`,
      label: `Theme: ${th.name}`,
      group: "Preferences",
      hint: th.dark ? "Dark" : "Light",
      icon: Palette,
      keywords: `theme color colour ${th.name} ${th.dark ? "dark" : "light"}`.toLowerCase(),
      run: () => setTheme(th.id),
    }));
    const lang: Command = {
      id: "lang",
      label: i18n.language?.startsWith("bn") ? "Switch to English" : "বাংলায় দেখুন (Bangla)",
      group: "Preferences",
      icon: Languages,
      keywords: "language bangla bengali english lang",
      run: () => i18n.changeLanguage(i18n.language?.startsWith("bn") ? "en" : "bn"),
    };
    return [...nav, ...themes, lang];
  }, [sections, t, i18n, router, setTheme]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands.filter((c) => c.group !== "Preferences" || c.id === "lang").slice(0, 40);
    const words = q.split(/\s+/);
    return commands.filter((c) => words.every((w) => c.keywords.includes(w))).slice(0, 40);
  }, [commands, query]);

  useEffect(() => setIndex(0), [query, open]);
  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const choose = useCallback(
    (c?: Command) => {
      if (!c) return;
      onOpenChange(false);
      c.run();
    },
    [onOpenChange]
  );

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndex((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(results[index]);
    }
  };

  let lastGroup = "";
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          className="fixed left-1/2 top-[12vh] z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border bg-popover text-popover-foreground shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
          onKeyDown={onKeyDown}
          aria-describedby={undefined}
        >
          <DialogPrimitive.Title className="sr-only">Search pages and commands</DialogPrimitive.Title>
          <div className="flex items-center gap-2 border-b px-4">
            <Search className="size-4 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search pages, actions, themes…"
              className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              aria-label="Search"
              maxLength={80}
            />
            <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">ESC</kbd>
          </div>
          <div ref={listRef} className="max-h-[50vh] overflow-y-auto p-2" role="listbox">
            {results.length === 0 && <p className="px-3 py-10 text-center text-sm text-muted-foreground">No results for “{query}”.</p>}
            {results.map((c, i) => {
              const header = c.group !== lastGroup ? c.group : null;
              lastGroup = c.group;
              return (
                <div key={c.id}>
                  {header && <p className="px-3 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground first:pt-1">{header}</p>}
                  <button
                    type="button"
                    data-index={i}
                    role="option"
                    aria-selected={i === index}
                    onMouseMove={() => setIndex(i)}
                    onClick={() => choose(c)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors cursor-pointer",
                      i === index ? "bg-accent text-accent-foreground" : "text-foreground"
                    )}
                  >
                    <c.icon className="size-4 shrink-0 opacity-70" />
                    <span className="flex-1 truncate">{c.label}</span>
                    {i === index ? <CornerDownLeft className="size-3.5 opacity-60" /> : <ArrowRight className="size-3.5 opacity-0" />}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-4 border-t bg-muted/40 px-4 py-2 text-[11px] text-muted-foreground">
            <span><kbd className="font-sans">↑↓</kbd> to move</span>
            <span><kbd className="font-sans">↵</kbd> to open</span>
            <span className="ml-auto">Ctrl / ⌘ + K</span>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
