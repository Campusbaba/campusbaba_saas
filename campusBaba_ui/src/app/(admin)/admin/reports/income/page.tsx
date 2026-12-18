"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { type ColumnDef } from "@tanstack/react-table";
import { useTranslation } from "react-i18next";
import { Banknote, CalendarRange, Info, PieChart as PieIcon, Trophy } from "lucide-react";
import { Header } from "@/components/layout/Header";
import { DataTable } from "@/components/datatable/DataTable";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChartTooltip, EmptyState, KpiCard, Legend, PageBody, PageHeader, Panel, SERIES, SkeletonBlock } from "@/components/kit";
import { usePayments } from "@/hooks/usePayments";
import { useFinanceAnalytics } from "@/hooks/useAnalytics";
import { pct, taka, takaCompact } from "@/lib/format";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const COLORS = SERIES;

const monthKey = (year: number, i: number) => `${year}-${String(i + 1).padStart(2, "0")}`;

/**
 * Income by calendar year.
 *
 * "Collected" is fee receipts (counter + online) plus legacy payments marked paid, taken from
 * /analytics/finance, which covers the last 24 months. Older years only have legacy payments
 * client-side, so those fall back to that figure and the page says so.
 */
export default function IncomeReportPage() {
  const { t } = useTranslation();
  const { payments, loading: paymentsLoading } = usePayments();
  const { data: fin, isLoading: finLoading } = useFinanceAnalytics(24);
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());

  const paid = useMemo(() => (payments ?? []).filter((p) => p.paymentStatus === "paid"), [payments]);
  const collectedByMonth = useMemo(() => new Map((fin?.series ?? []).map((s) => [s.month, s.collected])), [fin]);

  const legacyFor = (y: number, i: number) =>
    paid
      .filter((p) => {
        const d = new Date(p.paidDate ?? p.createdAt);
        return d.getFullYear() === y && d.getMonth() === i;
      })
      .reduce((s, p) => s + (p.amount ?? 0), 0);

  // A year is fully covered when every month of it that has started is in the analytics window.
  const lastMonth = year === now.getFullYear() ? now.getMonth() : 11;
  const covered = !!fin && Array.from({ length: lastMonth + 1 }, (_, i) => monthKey(year, i)).every((k) => collectedByMonth.has(k));

  const monthlyData = useMemo(
    () =>
      MONTHS.map((month, i) => {
        const legacy = legacyFor(year, i);
        const collected = collectedByMonth.get(monthKey(year, i));
        const amount = collected ?? legacy;
        return { month, key: monthKey(year, i), amount, legacy, receipts: Math.max(0, amount - legacy), future: year === now.getFullYear() && i > now.getMonth() };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [paid, collectedByMonth, year]
  );

  const elapsed = monthlyData.filter((m) => !m.future);
  const total = elapsed.reduce((s, r) => s + r.amount, 0);
  const avg = elapsed.length ? total / elapsed.length : 0;
  const best = total > 0 ? [...elapsed].sort((a, b) => b.amount - a.amount)[0] : null;
  const prevTotal = MONTHS.slice(0, lastMonth + 1).reduce((s, _, i) => s + (collectedByMonth.get(monthKey(year - 1, i)) ?? legacyFor(year - 1, i)), 0);
  const yoy = prevTotal > 0 ? ((total - prevTotal) / prevTotal) * 100 : null;

  const sourceData = useMemo(() => {
    const map: Record<string, number> = {};
    paid
      .filter((p) => new Date(p.paidDate ?? p.createdAt).getFullYear() === year)
      .forEach((p) => {
        const k = p.paymentType ?? "other";
        map[k] = (map[k] ?? 0) + (p.amount ?? 0);
      });
    const receipts = monthlyData.reduce((s, m) => s + m.receipts, 0);
    if (receipts > 0) map["Fee receipts"] = receipts;
    return Object.entries(map)
      .map(([name, value]) => ({ name: name.charAt(0).toUpperCase() + name.slice(1), value }))
      .sort((a, b) => b.value - a.value);
  }, [paid, monthlyData, year]);

  const loading = paymentsLoading || finLoading;
  const years = Array.from({ length: 5 }, (_, i) => now.getFullYear() - i);

  type IncomeRow = (typeof monthlyData)[number];
  const columns: ColumnDef<IncomeRow, unknown>[] = [
    { accessorKey: "month", header: t("reports.month") },
    { accessorKey: "receipts", header: "Fee receipts (৳)", cell: ({ getValue }) => <span className="tabular-nums">{taka(getValue() as number)}</span> },
    { accessorKey: "legacy", header: "Other payments (৳)", cell: ({ getValue }) => <span className="tabular-nums">{taka(getValue() as number)}</span> },
    { accessorKey: "amount", header: t("reports.incomeTaka"), cell: ({ getValue }) => <span className="font-medium tabular-nums text-success">{taka(getValue() as number)}</span> },
    { id: "pct", header: t("reports.percentOfTotal"), accessorFn: (r) => (total ? `${((r.amount / total) * 100).toFixed(1)}%` : "—") },
  ];

  return (
    <>
      <Header title={t("reports.incomeReportTitle")} />
      <PageBody>
        <PageHeader
          eyebrow="Reports"
          title={t("reports.incomeReportTitle")}
          description="Money received by month: fee receipts from the counter and online, plus other recorded payments."
          actions={
            <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
              <SelectTrigger className="h-9 w-28" aria-label="Year">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {years.map((y) => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        />

        {!loading && !covered && (
          <div className="flex items-start gap-2 rounded-lg border border-border bg-info-bg px-3 py-2 text-xs text-info">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <span>
              Fee receipts are summarised for the last 24 months only. Months of {year} outside that window show other recorded payments.{" "}
              <Link href="/admin/reports/finance" className="font-medium underline underline-offset-2">Open finance analytics</Link>
            </span>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label={`Collected in ${year}`} value={taka(total)} icon={Banknote} tone="success" delta={yoy} hint={yoy == null ? "No prior-year figure to compare" : `vs ${taka(prevTotal)} same period ${year - 1}`} spark={elapsed.map((m) => ({ v: m.amount }))} loading={loading} />
          <KpiCard label="Monthly average" value={taka(avg)} icon={CalendarRange} hint={`Over ${elapsed.length} month${elapsed.length === 1 ? "" : "s"}`} loading={loading} />
          <KpiCard label={t("reports.bestMonth")} value={best ? `${best.month} ${year}` : "—"} icon={Trophy} tone="info" hint={best ? taka(best.amount) : "Nothing collected yet"} loading={loading} />
          <KpiCard label="Largest source" value={sourceData[0]?.name ?? "—"} icon={PieIcon} tone="warning" hint={sourceData[0] && total ? `${pct((sourceData[0].value / total) * 100)} of income` : "No income recorded"} loading={loading} />
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          <Panel className="xl:col-span-2" title={t("reports.monthlyIncome")} description={`${year} · ${taka(total)} received`}>
            {loading ? (
              <SkeletonBlock className="h-72 w-full" />
            ) : total === 0 ? (
              <EmptyState title={`No income recorded in ${year}`} description="Collections appear here as fees are received at the counter or paid online." action={<Button asChild size="sm"><Link href="/admin/fees">Open fees</Link></Button>} />
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={monthlyData} margin={{ top: 5, right: 12, bottom: 0, left: 0 }}>
                    <defs>
                      <linearGradient id="incomeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={SERIES[1]} stopOpacity={0.3} />
                        <stop offset="95%" stopColor={SERIES[1]} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="month" tickLine={false} axisLine={false} />
                    <YAxis tickFormatter={(v) => takaCompact(v)} tickLine={false} axisLine={false} width={56} />
                    <Tooltip content={<ChartTooltip formatValue={(v) => taka(v)} />} />
                    <Area type="monotone" dataKey="amount" name="Collected" stroke={SERIES[1]} fill="url(#incomeGrad)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>

          <Panel title="Income by source" description={`Share of ${year} income`}>
            {loading ? (
              <SkeletonBlock className="h-72 w-full" />
            ) : sourceData.length === 0 ? (
              <EmptyState title="No sources yet" description="Each payment type gets a slice once money comes in." />
            ) : (
              <div className="space-y-3">
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={sourceData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2} stroke="var(--card)">
                        {sourceData.map((_, i) => (
                          <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip content={<ChartTooltip formatValue={(v) => taka(v)} />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <Legend items={sourceData.slice(0, 6).map((s, i) => ({ label: `${s.name} · ${pct(total ? (s.value / total) * 100 : 0)}`, color: COLORS[i % COLORS.length] }))} />
              </div>
            )}
          </Panel>
        </div>

        <DataTable data={monthlyData} columns={columns} title={t("reports.monthlyBreakdown")} exportFilename={`income_${year}`} pageSize={12} />
      </PageBody>
    </>
  );
}
