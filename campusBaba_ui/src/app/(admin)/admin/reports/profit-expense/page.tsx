"use client";

import { useState } from "react";
import Link from "next/link";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { type ColumnDef } from "@tanstack/react-table";
import { useTranslation } from "react-i18next";
import { Banknote, Info, Percent, Receipt, Scale } from "lucide-react";
import { Header } from "@/components/layout/Header";
import { DataTable } from "@/components/datatable/DataTable";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChartTooltip, EmptyState, KpiCard, Legend, PageBody, PageHeader, Panel, SERIES, SkeletonBlock } from "@/components/kit";
import { useYearFinance, type YearMonthRow } from "@/hooks/useYearFinance";
import { pct, taka, takaCompact } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function ProfitExpensePage() {
  const { t } = useTranslation();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const { rows, covered, loading } = useYearFinance(year);

  const elapsed = rows.filter((r) => !r.future);
  const totalIncome = elapsed.reduce((s, r) => s + r.income, 0);
  const totalExpense = elapsed.reduce((s, r) => s + r.expense, 0);
  const net = totalIncome - totalExpense;
  const margin = totalIncome > 0 ? (net / totalIncome) * 100 : null;
  const lossMonths = elapsed.filter((r) => r.profit < 0 && (r.income > 0 || r.expense > 0)).length;
  const hasData = elapsed.some((r) => r.income > 0 || r.expense > 0);
  const years = Array.from({ length: 5 }, (_, i) => thisYear - i);

  const columns: ColumnDef<YearMonthRow, unknown>[] = [
    { accessorKey: "month", header: t("reports.month") },
    { accessorKey: "income", header: t("reports.incomeTaka"), cell: ({ getValue }) => <span className="tabular-nums text-success">{taka(getValue() as number)}</span> },
    { accessorKey: "expense", header: t("reports.expenseTaka"), cell: ({ getValue }) => <span className="tabular-nums text-danger">{taka(getValue() as number)}</span> },
    {
      accessorKey: "profit",
      header: t("reports.netProfitTaka"),
      cell: ({ getValue }) => {
        const v = getValue() as number;
        return <span className={cn("font-semibold tabular-nums", v >= 0 ? "text-success" : "text-danger")}>{taka(v)}</span>;
      },
    },
    { id: "margin", header: "Margin", accessorFn: (r) => (r.income > 0 ? `${((r.profit / r.income) * 100).toFixed(1)}%` : "—") },
  ];

  return (
    <>
      <Header title={t("reports.profitExpense")} />
      <PageBody>
        <PageHeader
          eyebrow="Reports"
          title={t("reports.profitExpense")}
          description="Money received against money spent, month by month. Salaries are included in expenses; rejected expenses are not."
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
              Full figures (including fee receipts) are available for the last 24 months. Older months of {year} use recorded payments and expenses only.{" "}
              <Link href="/admin/reports/finance" className="font-medium underline underline-offset-2">Open finance analytics</Link>
            </span>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label={`Income ${year}`} value={taka(totalIncome)} icon={Banknote} tone="success" spark={elapsed.map((r) => ({ v: r.income }))} loading={loading} />
          <KpiCard label={`Expenses ${year}`} value={taka(totalExpense)} icon={Receipt} tone="warning" spark={elapsed.map((r) => ({ v: r.expense }))} loading={loading} />
          <KpiCard label="Net surplus" value={taka(net)} icon={Scale} tone={net >= 0 ? "success" : "danger"} hint={lossMonths ? `${lossMonths} month${lossMonths === 1 ? "" : "s"} ran at a loss` : "No loss-making months"} loading={loading} />
          <KpiCard label="Operating margin" value={margin == null ? "—" : pct(margin)} icon={Percent} tone="info" hint="Net surplus as a share of income" loading={loading} />
        </div>

        <Panel
          title="Income vs expenses"
          description={`${year} · bars are monthly totals, the line is the surplus or deficit`}
          actions={<Legend items={[{ label: "Income", color: SERIES[1] }, { label: "Expenses", color: SERIES[3] }, { label: "Net", color: SERIES[0] }]} />}
        >
          {loading ? (
            <SkeletonBlock className="h-80 w-full" />
          ) : !hasData ? (
            <EmptyState title={`Nothing recorded for ${year}`} description="Collect fees and record expenses to compare them here." action={<Button asChild size="sm"><Link href="/admin/expenses">Record an expense</Link></Button>} />
          ) : (
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={rows} margin={{ top: 5, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="month" tickLine={false} axisLine={false} />
                  <YAxis tickFormatter={(v) => takaCompact(v)} tickLine={false} axisLine={false} width={60} />
                  <ReferenceLine y={0} stroke="var(--border)" />
                  <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltip formatValue={(v) => taka(v)} />} />
                  <Bar dataKey="income" name="Income" fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="expense" name="Expenses" fill={SERIES[3]} radius={[4, 4, 0, 0]} maxBarSize={28} />
                  <Line dataKey="profit" name="Net" type="monotone" stroke={SERIES[0]} strokeWidth={2} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <DataTable data={rows} columns={columns} title={t("reports.monthlyBreakdown")} exportFilename={`profit_expense_${year}`} pageSize={12} />
      </PageBody>
    </>
  );
}
