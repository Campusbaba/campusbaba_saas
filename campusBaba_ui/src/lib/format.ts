/** Number formatting for Bangladesh: lakh/crore grouping and compact ৳ amounts. */
const enIN = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const enIN2 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

export function taka(n: unknown, opts: { decimals?: boolean } = {}): string {
  const v = Number(n) || 0;
  const s = (opts.decimals ? enIN2 : enIN).format(Math.abs(v));
  return `${v < 0 ? "−" : ""}৳${s}`;
}

/** ৳1.25Cr, ৳12.4L, ৳45.2K, ৳950 */
export function takaCompact(n: unknown): string {
  const v = Number(n) || 0;
  const a = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  const fmt = (x: number, unit: string) => `${sign}৳${x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2)}${unit}`;
  if (a >= 1e7) return fmt(a / 1e7, "Cr");
  if (a >= 1e5) return fmt(a / 1e5, "L");
  if (a >= 1e3) return fmt(a / 1e3, "K");
  return `${sign}৳${a.toFixed(0)}`;
}

export function num(n: unknown): string {
  return enIN.format(Number(n) || 0);
}

export function pct(n: unknown, digits = 1): string {
  const v = Number(n) || 0;
  return `${v.toFixed(digits).replace(/\.0+$/, "")}%`;
}

export function monthLabel(ym: string, withYear = false): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return ym;
  const d = new Date(Date.UTC(y, m - 1, 1));
  return d.toLocaleString("en-GB", { month: "short", ...(withYear ? { year: "2-digit" } : {}), timeZone: "UTC" });
}

export function dayLabel(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? ymd : d.toLocaleString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function greeting(now = new Date()): string {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Dhaka" }).format(now));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
