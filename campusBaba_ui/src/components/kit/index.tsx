"use client";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Inbox, Minus } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------- layout */

export function PageBody({ children, className }: { children: React.ReactNode; className?: string }) {
  return <main className={cn("mx-auto w-full max-w-[1600px] space-y-5 p-4 sm:p-6 animate-in-page", className)}>{children}</main>;
}

export function PageHeader({ title, description, actions, eyebrow }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; eyebrow?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-xs font-medium text-primary">{eyebrow}</p>}
        <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, description, actions, children, className, bodyClassName }: { title?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-xl border bg-card text-card-foreground shadow-[var(--shadow-card)]", className)}>
      {(title || actions) && (
        <div className="flex items-start justify-between gap-3 px-5 pt-4">
          <div className="min-w-0">
            {title && <h3 className="text-sm font-semibold">{title}</h3>}
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn("min-w-0 flex-1 p-5", (title || actions) && "pt-3", bodyClassName)}>{children}</div>
    </section>
  );
}

/* ---------------------------------------------------------------- KPI */

export function Delta({ value, inverse = false, suffix = "%" }: { value: number | null | undefined; inverse?: boolean; suffix?: string }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const up = value > 0;
  const flat = Math.abs(value) < 0.05;
  const good = flat ? null : inverse ? !up : up;
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular",
        good === null ? "bg-muted text-muted-foreground" : good ? "bg-success-bg text-success" : "bg-danger-bg text-danger"
      )}
    >
      <Icon className="size-3" />
      {Math.abs(value).toFixed(1).replace(/\.0$/, "")}
      {suffix}
    </span>
  );
}

export function Sparkline({ data, dataKey = "v", color = "var(--chart-1)", height = 36 }: { data: Record<string, number | string>[]; dataKey?: string; color?: string; height?: number }) {
  if (!data?.length) return null;
  const id = `spark-${dataKey}-${color.replace(/[^a-z0-9]/gi, "")}`;
  return (
    <div style={{ height }} className="w-full" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area type="monotone" dataKey={dataKey} stroke={color} strokeWidth={1.75} fill={`url(#${id})`} isAnimationActive={false} dot={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function KpiCard({
  label, value, icon: Icon, delta, deltaInverse, hint, spark, sparkKey, tone = "primary", href, loading,
}: {
  label: string;
  value: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  delta?: number | null;
  deltaInverse?: boolean;
  hint?: React.ReactNode;
  spark?: Record<string, number | string>[];
  sparkKey?: string;
  tone?: "primary" | "success" | "warning" | "danger" | "info";
  href?: string;
  loading?: boolean;
}) {
  const toneCls: Record<string, string> = {
    primary: "bg-primary-soft text-primary",
    success: "bg-success-bg text-success",
    warning: "bg-warning-bg text-warning",
    danger: "bg-danger-bg text-danger",
    info: "bg-info-bg text-info",
  };
  const sparkColor: Record<string, string> = { primary: "var(--chart-1)", success: "var(--success)", warning: "var(--warning)", danger: "var(--danger)", info: "var(--info)" };
  const body = (
    <div className="flex h-full flex-col rounded-xl border bg-card p-4 shadow-[var(--shadow-card)] transition-shadow hover:shadow-[var(--shadow-raised)]">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[12.5px] font-medium text-muted-foreground">{label}</p>
        {Icon && (
          <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", toneCls[tone])}>
            <Icon className="size-4" />
          </span>
        )}
      </div>
      {loading ? (
        <div className="skeleton mt-2 h-7 w-28" />
      ) : (
        <div className="mt-1 flex flex-wrap items-baseline gap-2">
          <p className="text-2xl font-semibold tracking-tight tabular">{value}</p>
          <Delta value={delta} inverse={deltaInverse} />
        </div>
      )}
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      {spark && spark.length > 1 && (
        <div className="mt-auto pt-2">
          <Sparkline data={spark} dataKey={sparkKey} color={sparkColor[tone]} />
        </div>
      )}
    </div>
  );
  return href ? (
    <Link href={href} className="block h-full rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {body}
    </Link>
  ) : (
    body
  );
}

/* ---------------------------------------------------------------- charts */

export const SERIES = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)"];

interface TooltipEntry { dataKey?: unknown; name?: unknown; value?: unknown; color?: string; payload?: any }
/** Theme-aware tooltip for every chart. Pass as <Tooltip content={<ChartTooltip formatValue={…} />} />. */
export function ChartTooltip({
  active, payload, label, formatValue = (v) => String(v), formatLabel,
}: { active?: boolean; payload?: readonly TooltipEntry[]; label?: unknown; formatValue?: (v: number, name?: string) => string; formatLabel?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-[9rem] rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
      {label !== undefined && label !== null && <p className="mb-1.5 font-medium">{formatLabel ? formatLabel(String(label)) : String(label)}</p>}
      <div className="space-y-1">
        {payload.map((p, i) => (
          <div key={`${String(p.dataKey)}-${i}`} className="flex items-center gap-2">
            <span className="size-2 rounded-full" style={{ background: p.color || p.payload?.fill }} />
            <span className="text-muted-foreground">{String(p.name ?? "")}</span>
            <span className="ml-auto pl-3 font-semibold tabular">{formatValue(Number(p.value), String(p.name ?? ""))}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className={cn("inline-block h-2 w-3 rounded-sm", i.dashed && "h-0 border-t-2 border-dashed")} style={i.dashed ? { borderColor: i.color } : { background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- misc */

export function EmptyState({ icon: Icon = Inbox, title, description, action, className }: { icon?: React.ComponentType<{ className?: string }>; title: string; description?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-4 py-10 text-center", className)}>
      <span className="mb-3 grid size-11 place-items-center rounded-full bg-muted">
        <Icon className="size-5 text-muted-foreground" />
      </span>
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="mt-1 max-w-sm text-xs text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Meter({ value, tone = "primary", className }: { value: number; tone?: "primary" | "success" | "warning" | "danger"; className?: string }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const color: Record<string, string> = { primary: "bg-primary", success: "bg-success", warning: "bg-warning", danger: "bg-danger" };
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}>
      <div className={cn("h-full rounded-full transition-[width] duration-500", color[tone])} style={{ width: `${v}%` }} />
    </div>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} />;
}

export function StatusDot({ tone }: { tone: "success" | "warning" | "danger" | "info" | "muted" }) {
  const c: Record<string, string> = { success: "bg-success", warning: "bg-warning", danger: "bg-danger", info: "bg-info", muted: "bg-muted-foreground/40" };
  return <span className={cn("inline-block size-2 rounded-full", c[tone])} aria-hidden />;
}
