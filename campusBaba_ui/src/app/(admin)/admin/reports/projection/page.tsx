"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { type ColumnDef } from "@tanstack/react-table";
import { useTranslation } from "react-i18next";
import { Banknote, Receipt, Scale, TrendingUp, Users } from "lucide-react";
import { Header } from "@/components/layout/Header";
import { DataTable } from "@/components/datatable/DataTable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChartTooltip, EmptyState, KpiCard, Legend, PageBody, PageHeader, Panel, SERIES, SkeletonBlock } from "@/components/kit";
import { useFinanceAnalytics } from "@/hooks/useAnalytics";
import { monthLabel, num, taka, takaCompact } from "@/lib/format";
import { cn } from "@/lib/utils";

const HORIZON = 6;

/** Least-squares line through the points, evaluated `n` steps past the last one. Never below zero. */
function projectNext(values: number[], n: number): number[] {
  const len = values.length;
  if (len === 0) return Array(n).fill(0);
  if (len === 1 || values.every((v) => v === values[0])) return Array(n).fill(Math.max(0, values[len - 1]));
  const meanX = (len - 1) / 2;
  const meanY = values.reduce((a, b) => a + b, 0) / len;
  const ssXX = values.reduce((s, _, x) => s + (x - meanX) ** 2, 0);
  const ssXY = values.reduce((s, y, x) => s + (x - meanX) * (y - meanY), 0);
  const slope = ssXY / ssXX;
  const intercept = meanY - slope * meanX;
  return Array.from({ length: n }, (_, i) => Math.max(0, Math.round(intercept + slope * (len + i))));
}

function addMonths(key: string, k: number) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + k, 1));
  return d.toISOString().slice(0, 7);
}

interface Row {
  key: string;
  month: string;
  income: number;
  expense: number;
  profit: number;
  projected: boolean;
}

/**
 * Six-month outlook. The trend is fitted on the last 12 completed months from /analytics/finance
 * (fee receipts + paid legacy payments; non-rejected expenses incl. salary). The running month is
 * shown as actual-to-date and left out of the fit, because a part month would drag the trend down.
 */
export default function ProjectionPage() {
  const { t } = useTranslation();
  const [growthRate, setGrowthRate] = useState(5);
  const { data: fin, isLoading } = useFinanceAnalytics(13);

  const { history, current, projection } = useMemo(() => {
    const series = fin?.series ?? [];
    const done = series.slice(0, -1).slice(-12);
    const running = series.at(-1);
    const toRow = (s: (typeof series)[number]): Row => ({ key: s.month, month: monthLabel(s.month, true), income: s.collected, expense: s.expenses, profit: s.collected - s.expenses, projected: false });
    const incomes = projectNext(done.map((s) => s.collected), HORIZON + 1);
    const costs = projectNext(done.map((s) => s.expenses), HORIZON + 1);
    const start = running?.month ?? new Date().toISOString().slice(0, 7);
    // Index 0 of the fit is the running month; the projection starts with the month after it.
    const proj: Row[] = Array.from({ length: HORIZON }, (_, i) => {
      const key = addMonths(start, i + 1);
      const income = Math.round(incomes[i + 1] * (1 + growthRate / 100));
      const expense = costs[i + 1];
      return { key, month: `${monthLabel(key, true)}*`, income, expense, profit: income - expense, projected: true };
    });
    return { history: done.map(toRow), current: running ? toRow(running) : null, projection: proj };
  }, [fin, growthRate]);

  const combined = [...history, ...(current ? [current] : []), ...projection];
  const hasHistory = history.some((r) => r.income > 0 || r.expense > 0);
  const last12Income = history.reduce((s, r) => s + r.income, 0);
  const projIncome = projection.reduce((s, r) => s + r.income, 0);
  const projExpense = projection.reduce((s, r) => s + r.expense, 0);
  const projNet = projIncome - projExpense;

  const columns: ColumnDef<Row, unknown>[] = [
    { accessorKey: "month", header: t("reports.month") },
    { accessorKey: "income", header: t("reports.projectedIncomeLabel"), cell: ({ getValue }) => <span className="tabular-nums text-success">{taka(getValue() as number)}</span> },
    { accessorKey: "expense", header: t("reports.projectedExpenseLabel"), cell: ({ getValue }) => <span className="tabular-nums text-danger">{taka(getValue() as number)}</span> },
    {
      accessorKey: "profit",
      header: t("reports.projectedProfit"),
      cell: ({ getValue }) => {
        const v = getValue() as number;
        return <span className={cn("font-semibold tabular-nums", v >= 0 ? "text-success" : "text-danger")}>{taka(v)}</span>;
      },
    },
  ];

  return (
    <>
      <Header title={t("reports.businessProjectionTitle")} />
      <PageBody>
        <PageHeader
          eyebrow="Reports"
          title={t("reports.businessProjectionTitle")}
          description="A straight-line trend through the last 12 completed months, with an optional uplift on income for planned growth (new batches, fee revisions)."
          actions={
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <TrendingUp className="size-3.5" />
              Income uplift %
              <Input type="number" value={growthRate} min={-50} max={200} onChange={(e) => setGrowthRate(Math.max(-50, Math.min(200, Number(e.target.value) || 0)))} className="h-9 w-20" />
            </label>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Income, last 12 months" value={taka(last12Income)} icon={Banknote} tone="success" spark={history.map((r) => ({ v: r.income }))} loading={isLoading} />
          <KpiCard label={`Projected income, next ${HORIZON} months`} value={taka(projIncome)} icon={TrendingUp} tone="info" hint={`Includes a ${growthRate}% uplift`} loading={isLoading} />
          <KpiCard label={`Projected expenses, next ${HORIZON} months`} value={taka(projExpense)} icon={Receipt} tone="warning" loading={isLoading} />
          <KpiCard label="Projected net" value={taka(projNet)} icon={Scale} tone={projNet >= 0 ? "success" : "danger"} hint={fin ? `${num(fin.kpis.activeStudents)} active students today` : undefined} loading={isLoading} />
        </div>

        <Panel
          title={t("reports.historicalPlusProjection")}
          description="* projected months. The dashed line marks the current month (actual to date)."
          actions={<Legend items={[{ label: "Income", color: SERIES[1] }, { label: "Expenses", color: SERIES[3] }, { label: "Net", color: SERIES[0] }]} />}
        >
          {isLoading ? (
            <SkeletonBlock className="h-80 w-full" />
          ) : !hasHistory ? (
            <EmptyState icon={Users} title="Not enough history to project" description="Projections need at least a couple of months of collections and expenses." action={<Button asChild size="sm"><Link href="/admin/reports/finance">Open finance analytics</Link></Button>} />
          ) : (
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={combined} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="month" tickLine={false} axisLine={false} minTickGap={8} />
                  <YAxis tickFormatter={(v) => takaCompact(v)} tickLine={false} axisLine={false} width={60} />
                  {current && <ReferenceLine x={current.month} stroke="var(--primary)" strokeDasharray="4 4" />}
                  <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltip formatValue={(v) => taka(v)} />} />
                  <Bar dataKey="income" name="Income" fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={24} />
                  <Bar dataKey="expense" name="Expenses" fill={SERIES[3]} radius={[4, 4, 0, 0]} maxBarSize={24} />
                  <Line dataKey="profit" name="Net" type="monotone" stroke={SERIES[0]} strokeWidth={2} dot={{ r: 2.5 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <DataTable data={projection} columns={columns} title={t("reports.sixMonthProjection")} exportFilename="business_projection" pageSize={6} />
      </PageBody>
    </>
  );
}
