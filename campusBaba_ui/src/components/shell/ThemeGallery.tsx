"use client";
import { Check } from "lucide-react";
import { APP_THEMES } from "@/lib/themes";
import { useAppTheme } from "@/components/providers/PreferencesProvider";
import { cn } from "@/lib/utils";

/** Grid of the eight themes with live swatches. Used in the top bar and in Settings. */
export function ThemeGallery({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme } = useAppTheme();
  return (
    <div className={cn("grid gap-2", compact ? "grid-cols-4" : "grid-cols-2 sm:grid-cols-4")} role="radiogroup" aria-label="Theme">
      {APP_THEMES.map((t) => {
        const active = theme === t.id;
        const [primary, sidebar, bg] = t.swatch;
        return (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={active}
            title={`${t.name}: ${t.description}`}
            onClick={() => setTheme(t.id)}
            className={cn(
              "group relative rounded-lg border p-1.5 text-left transition-all hover:shadow-[var(--shadow-raised)] cursor-pointer",
              active ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/40"
            )}
          >
            <span className="flex h-10 overflow-hidden rounded-md border border-black/5" style={{ background: bg }} aria-hidden>
              <span className="w-1/3" style={{ background: sidebar }} />
              <span className="flex flex-1 flex-col justify-center gap-1 px-1.5">
                <span className="h-1.5 w-3/4 rounded-full" style={{ background: primary }} />
                <span className="h-1.5 w-1/2 rounded-full opacity-25" style={{ background: t.dark ? "#fff" : "#000" }} />
              </span>
            </span>
            <span className="mt-1 flex items-center justify-between gap-1 px-0.5">
              <span className="truncate text-[11px] font-medium">{t.name}</span>
              {active && <Check className="size-3 text-primary shrink-0" />}
            </span>
            {!compact && <span className="block px-0.5 text-[10px] leading-tight text-muted-foreground truncate">{t.description}</span>}
          </button>
        );
      })}
    </div>
  );
}
