"use client";
import { useState } from "react";
import Link from "next/link";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, LineChart, Pie, PieChart, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  Banknote, CalendarClock, CircleAlert, Download, Gift, Percent, PiggyBank, Printer, Receipt, Scale, TrendingUp, UserX, Users, Wallet,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { ChartTooltip, EmptyState, KpiCard, Legend, Meter, PageBody, PageHeader, Panel, SERIES, SkeletonBlock } from "@/components/kit";
import { useFinanceAnalytics, type FinanceAnalytics } from "@/hooks/useAnalytics";
import { monthLabel, num, pct, taka, takaCompact } from "@/lib/format";
import { cn } from "@/lib/utils";

const METHOD_LABEL: Record<string, string> = { cash: "Cash", bkash: "bKash", nagad: "Nagad", rocket: "Rocket", bank: "Bank", card: "Card", sslcommerz: "SSLCommerz", cheque: "Cheque" };
const AGING_LABEL: Record<string, string> = { current: "Not yet due", "1-30": "1–30 days", "31-60": "31–60 days", "61-90": "61–90 days", "90+": "90+ days" };
const AGING_COLORS: Record<string, string> = { current: "var(--chart-2)", "1-30": "var(--chart-3)", "31-60": "var(--chart-5)", "61-90": "var(--chart-4)", "90+": "var(--danger)" };

function downloadStatement(d: FinanceAnalytics) {
  const cell = (v: string | number) => {
    const s = String(v);
    const t = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const head = ["Month", "Billed", "Waivers", "Collected", "Expenses", "Of which payroll", "Net cash", "Margin %", "Collection rate %"];
  const rows = d.series.map((s) => [s.month, s.billed, s.waivers, s.collected, s.expenses, s.payroll, s.net, s.margin, s.collectionRate]);
  const csv = [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `finance-statement-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export default function FinanceAnalyticsPage() {
  const [months, setMonths] = useState(12);
  const { data, isLoading, isError, refetch } = useFinanceAnalytics(months);
  const k = data?.kpis;
  const series = data?.series ?? [];
  const totals = series.reduce(
    (t, s) => ({ billed: t.billed + s.billed, waivers: t.waivers + s.waivers, collected: t.collected + s.collected, expenses: t.expenses + s.expenses, payroll: t.payroll + s.payroll, net: t.net + s.net }),
    { billed: 0, waivers: 0, collected: 0, expenses: 0, payroll: 0, net: 0 }
  );
  const agingTotal = (data?.aging ?? []).reduce((s, a) => s + a.amount, 0);
  const noActivity = !isLoading && series.every((s) => !s.billed && !s.collected && !s.expenses);

  return (
    <>
      <Header title="Finance analytics" />
      <PageBody>
        <PageHeader
          eyebrow="Insights"
          title="Finance analytics"
          description="Income, spending, dues and cash for your institution. Figures update as you collect fees and record expenses."
          actions={
            <>
              <div className="flex h-8 items-center rounded-lg border bg-card p-0.5 text-xs font-medium" role="group" aria-label="Period">
                {[6, 12, 24].map((m) => (
                  <button key={m} type="button" onClick={() => setMonths(m)} aria-pressed={months === m} className={cn("h-full rounded-md px-2.5 transition-colors cursor-pointer", months === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                    {m}M
                  </button>
                ))}
              </div>
              <Button size="sm" variant="outline" disabled={!data} onClick={() => data && downloadStatement(data)}>
                <Download className="size-4" /> Statement CSV
              </Button>
              <Button size="sm" variant="outline" onClick={() => window.print()}>
                <Printer className="size-4" /> Print
              </Button>
            </>
          }
        />

        {isError && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-bg px-4 py-3 text-sm text-danger">
            <span className="flex items-center gap-2"><CircleAlert className="size-4" /> Could not load finance analytics.</span>
            <Button size="sm" variant="outline" onClick={() => refetch()}>Retry</Button>
          </div>
        )}

        {/* Headline KPIs (period) */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label={`Collected · last ${Math.min(12, months)} months`} value={takaCompact(k?.collected12m)} hint={k ? `${taka(k.collectedThisMonth)} this month` : undefined} delta={k?.collectedChange} icon={Banknote} tone="success" spark={series.map((s) => ({ v: s.collected }))} loading={isLoading} />
          <KpiCard label="Expenses" value={takaCompact(k?.expenses12m)} hint={k ? `Payroll is ${pct(k.payrollShare12m)} of spending` : undefined} delta={k?.expensesChange} deltaInverse icon={Wallet} tone="warning" spark={series.map((s) => ({ v: s.expenses }))} loading={isLoading} />
          <KpiCard label="Net surplus" value={takaCompact(k?.net12m)} hint={k ? `Operating margin ${pct(k.operatingMargin12m)}` : undefined} icon={PiggyBank} tone={k && k.net12m < 0 ? "danger" : "primary"} spark={series.map((s) => ({ v: s.cumulativeNet }))} loading={isLoading} />
          <KpiCard label="Collection rate" value={pct(k?.collectionRate12m)} hint="Paid share of invoices billed in the period" icon={Percent} tone={k && k.collectionRate12m < 70 ? "danger" : k && k.collectionRate12m < 85 ? "warning" : "success"} loading={isLoading} />
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
          {[
            { label: "Outstanding", value: takaCompact(k?.outstanding), hint: k ? `${pct(k.overdueShare)} overdue` : "", icon: Receipt },
            { label: "Days sales outstanding", value: k ? `${num(k.dso)} days` : "—", hint: "Billing still unpaid", icon: CalendarClock },
            { label: "Revenue / student / month", value: takaCompact(k?.revenuePerStudentMonthly), hint: k ? `${num(k.activeStudents)} active students` : "", icon: Users },
            { label: "Students with dues", value: num(k?.defaulterCount), hint: k ? `${pct(k.defaulterShare)} of students` : "", icon: UserX },
            { label: "Waivers & discounts", value: takaCompact(k?.waivers12m), hint: k ? `${pct(k.waiverShare12m)} of gross billing` : "", icon: Gift },
            { label: "Due in 7 days", value: takaCompact(k?.dueNext7Days), hint: "Expected soon", icon: Scale },
          ].map((m) => (
            <div key={m.label} className="rounded-xl border bg-card p-3.5 shadow-[var(--shadow-card)]">
              <div className="flex items-center gap-2 text-muted-foreground">
                <m.icon className="size-3.5" />
                <p className="truncate text-[11.5px] font-medium">{m.label}</p>
              </div>
              {isLoading ? <SkeletonBlock className="mt-2 h-6 w-20" /> : <p className="mt-1.5 text-lg font-semibold tabular">{m.value}</p>}
              <p className="truncate text-[11px] text-muted-foreground">{m.hint}</p>
            </div>
          ))}
        </div>

        {noActivity ? (
          <Panel>
            <EmptyState icon={TrendingUp} title="No financial activity in this period" description="Create fee structures and generate invoices, record collections at the counter or online, and add expenses. The analysis builds itself from those records." action={<Button asChild size="sm"><Link href="/admin/fees">Open fees</Link></Button>} />
          </Panel>
        ) : (
          <>
            {/* P&L + forecast */}
            <div className="grid gap-4 xl:grid-cols-3">
              <Panel className="xl:col-span-2" title="Income vs expenses" description="Monthly cash collected and spent, with net result">
                {isLoading ? <SkeletonBlock className="h-80 w-full" /> : (
                  <>
                    <Legend items={[{ label: "Collected", color: SERIES[1] }, { label: "Expenses", color: SERIES[3] }, { label: "Billed", color: SERIES[0], dashed: true }, { label: "Net", color: "var(--foreground)" }]} />
                    <div className="mt-3 h-80">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={series} margin={{ top: 5, right: 5, bottom: 0, left: 0 }}>
                          <CartesianGrid vertical={false} strokeDasharray="3 3" />
                          <XAxis dataKey="month" tickFormatter={(m) => monthLabel(m)} tickLine={false} axisLine={false} />
                          <YAxis tickFormatter={(v) => takaCompact(v)} tickLine={false} axisLine={false} width={64} />
                          <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltip formatValue={(v) => taka(v)} formatLabel={(m) => monthLabel(m, true)} />} />
                          <ReferenceLine y={0} stroke="var(--border)" />
                          <Bar dataKey="collected" name="Collected" fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={26} />
                          <Bar dataKey="expenses" name="Expenses" fill={SERIES[3]} radius={[4, 4, 0, 0]} maxBarSize={26} />
                          <Line dataKey="billed" name="Billed" stroke={SERIES[0]} strokeDasharray="5 4" strokeWidth={1.75} dot={false} type="monotone" />
                          <Line dataKey="net" name="Net" stroke="var(--foreground)" strokeWidth={2} dot={{ r: 2.5 }} type="monotone" />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </>
                )}
              </Panel>

              <Panel title={`Forecast · ${data ? monthLabel(data.forecast.month, true) : "next month"}`} description="Based on recurring fees, recent collection rate and expected recovery of dues">
                {isLoading || !data ? <SkeletonBlock className="h-80 w-full" /> : (
                  <div className="space-y-4">
                    {[
                      { label: "Expected billing", value: data.forecast.expectedBilling, tone: "text-foreground" },
                      { label: "Expected collection", value: data.forecast.expectedCollection, tone: "text-success" },
                      { label: "Expected expenses", value: data.forecast.expectedExpenses, tone: "text-warning" },
                    ].map((r) => (
                      <div key={r.label} className="flex items-center justify-between border-b pb-3 text-sm">
                        <span className="text-muted-foreground">{r.label}</span>
                        <span className={cn("font-semibold tabular", r.tone)}>{taka(r.value)}</span>
                      </div>
                    ))}
                    <div className="rounded-xl bg-primary-soft p-4">
                      <p className="text-xs font-medium text-muted-foreground">Expected net cash</p>
                      <p className={cn("mt-1 text-2xl font-semibold tabular", data.forecast.expectedNet < 0 ? "text-danger" : "text-primary")}>{taka(data.forecast.expectedNet)}</p>
                    </div>
                    <ul className="space-y-1.5 text-xs text-muted-foreground">
                      <li>• Recent collection rate used: <span className="font-medium text-foreground">{pct(data.forecast.basis.collectionRate)}</span></li>
                      <li>• Expected recovery of overdue dues: <span className="font-medium text-foreground">{taka(data.forecast.basis.arrearsRecovery)}</span></li>
                      <li>• Expenses: average of the last 3 months</li>
                    </ul>
                  </div>
                )}
              </Panel>
            </div>

            {/* Cash + collection efficiency */}
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Cumulative net cash" description="Running total of collections minus expenses over the period">
                {isLoading ? <SkeletonBlock className="h-60 w-full" /> : (
                  <div className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={series} margin={{ top: 5, right: 5, bottom: 0, left: 0 }}>
                        <defs>
                          <linearGradient id="cumFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.3} />
                            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid vertical={false} strokeDasharray="3 3" />
                        <XAxis dataKey="month" tickFormatter={(m) => monthLabel(m)} tickLine={false} axisLine={false} />
                        <YAxis tickFormatter={(v) => takaCompact(v)} tickLine={false} axisLine={false} width={64} />
                        <Tooltip content={<ChartTooltip formatValue={(v) => taka(v)} formatLabel={(m) => monthLabel(m, true)} />} />
                        <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeDasharray="3 3" />
                        <Area dataKey="cumulativeNet" name="Cumulative net" type="monotone" stroke="var(--chart-1)" strokeWidth={2} fill="url(#cumFill)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>

              <Panel title="Collection efficiency" description="Paid share of each billing month · target 85%">
                {isLoading ? <SkeletonBlock className="h-60 w-full" /> : (
                  <div className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={series} margin={{ top: 5, right: 5, bottom: 0, left: 0 }}>
                        <CartesianGrid vertical={false} strokeDasharray="3 3" />
                        <XAxis dataKey="month" tickFormatter={(m) => monthLabel(m)} tickLine={false} axisLine={false} />
                        <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tickLine={false} axisLine={false} width={40} />
                        <Tooltip content={<ChartTooltip formatValue={(v, n) => (n === "Margin" ? pct(v) : pct(v))} formatLabel={(m) => monthLabel(m, true)} />} />
                        <ReferenceLine y={85} stroke="var(--success)" strokeDasharray="4 4" label={{ value: "Target", position: "insideTopRight", fill: "var(--success)", fontSize: 10 }} />
                        <Line dataKey="collectionRate" name="Collection rate" stroke="var(--chart-1)" strokeWidth={2.25} dot={{ r: 3 }} type="monotone" />
                        <Line dataKey="margin" name="Margin" stroke="var(--chart-3)" strokeWidth={1.5} strokeDasharray="4 3" dot={false} type="monotone" />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>
            </div>

            {/* Mixes */}
            <div className="grid gap-4 lg:grid-cols-3">
              <Panel title="How families pay" description="Collections by payment method, last 12 months">
                {isLoading ? <SkeletonBlock className="h-56 w-full" /> : !data?.methodMix.length ? <EmptyState title="No collections yet" /> : (
                  <div className="flex items-center gap-4">
                    <div className="h-44 w-44 shrink-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={data.methodMix} dataKey="amount" nameKey="method" innerRadius="62%" outerRadius="100%" paddingAngle={2} stroke="var(--card)" strokeWidth={2}>
                            {data.methodMix.map((m, i) => <Cell key={m.method} fill={SERIES[i % SERIES.length]} />)}
                          </Pie>
                          <Tooltip content={<ChartTooltip formatValue={(v) => taka(v)} />} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <ul className="min-w-0 flex-1 space-y-2 text-sm">
                      {data.methodMix.slice(0, 6).map((m, i) => (
                        <li key={m.method} className="flex items-center gap-2">
                          <span className="size-2.5 shrink-0 rounded-sm" style={{ background: SERIES[i % SERIES.length] }} />
                          <span className="flex-1 truncate">{METHOD_LABEL[m.method] || m.method}</span>
                          <span className="text-xs text-muted-foreground tabular">{pct(m.share)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Panel>

              <Panel title="Where the money goes" description="Expenses by category, last 12 months">
                {isLoading ? <SkeletonBlock className="h-56 w-full" /> : !data?.expenseByCategory.length ? <EmptyState title="No expenses recorded" action={<Button asChild size="sm" variant="outline"><Link href="/admin/expenses">Add expense</Link></Button>} /> : (
                  <ul className="space-y-3">
                    {data.expenseByCategory.map((e, i) => (
                      <li key={e.category}>
                        <div className="mb-1 flex items-center justify-between text-sm">
                          <span className="capitalize text-muted-foreground">{e.category}</span>
                          <span className="font-medium tabular">{takaCompact(e.amount)} <span className="text-xs font-normal text-muted-foreground">({pct(e.share)})</span></span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full" style={{ width: `${e.share}%`, background: SERIES[(i + 3) % SERIES.length] }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>

              <Panel title="Receivables aging" description={`${taka(agingTotal)} outstanding`}>
                {isLoading ? <SkeletonBlock className="h-56 w-full" /> : agingTotal <= 0 ? <EmptyState title="Nothing outstanding" /> : (
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data!.aging} layout="vertical" margin={{ top: 0, right: 10, bottom: 0, left: 0 }}>
                        <XAxis type="number" hide />
                        <YAxis type="category" dataKey="bucket" tickFormatter={(b) => AGING_LABEL[b] || b} tickLine={false} axisLine={false} width={88} />
                        <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltip formatValue={(v) => taka(v)} formatLabel={(b) => AGING_LABEL[b] || b} />} />
                        <Bar dataKey="amount" name="Outstanding" radius={[0, 4, 4, 0]} barSize={18}>
                          {data!.aging.map((a) => <Cell key={a.bucket} fill={AGING_COLORS[a.bucket]} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>
            </div>

            {/* Statement */}
            <Panel title="Monthly statement" description="Billing, waivers, collections and expenses per month" bodyClassName="p-0 pt-0">
              <div className="overflow-x-auto">
                <table className="dt-table">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th className="text-right">Billed</th>
                      <th className="text-right">Waivers</th>
                      <th className="text-right">Collected</th>
                      <th className="text-right">Expenses</th>
                      <th className="text-right">Payroll</th>
                      <th className="text-right">Net cash</th>
                      <th className="text-right">Margin</th>
                      <th className="w-40">Collection rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...series].reverse().map((s) => (
                      <tr key={s.month}>
                        <td className="font-medium">{monthLabel(s.month, true)}</td>
                        <td className="text-right">{taka(s.billed)}</td>
                        <td className="text-right text-muted-foreground">{taka(s.waivers)}</td>
                        <td className="text-right">{taka(s.collected)}</td>
                        <td className="text-right">{taka(s.expenses)}</td>
                        <td className="text-right text-muted-foreground">{taka(s.payroll)}</td>
                        <td className={cn("text-right font-medium", s.net < 0 ? "text-danger" : "text-success")}>{taka(s.net)}</td>
                        <td className="text-right text-muted-foreground">{s.collected ? pct(s.margin) : "—"}</td>
                        <td>
                          <div className="flex items-center gap-2">
                            <Meter value={s.collectionRate} tone={s.collectionRate >= 85 ? "success" : s.collectionRate >= 60 ? "warning" : "danger"} />
                            <span className="w-11 text-right text-xs tabular">{s.billed ? pct(s.collectionRate) : "—"}</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-surface-2 font-semibold">
                      <td>Total</td>
                      <td className="text-right">{taka(totals.billed)}</td>
                      <td className="text-right">{taka(totals.waivers)}</td>
                      <td className="text-right">{taka(totals.collected)}</td>
                      <td className="text-right">{taka(totals.expenses)}</td>
                      <td className="text-right">{taka(totals.payroll)}</td>
                      <td className={cn("text-right", totals.net < 0 ? "text-danger" : "text-success")}>{taka(totals.net)}</td>
                      <td className="text-right">{totals.collected ? pct(((totals.collected - totals.expenses) / totals.collected) * 100) : "—"}</td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              </div>
            </Panel>

            {/* Class + defaulters */}
            <div className="grid gap-4 xl:grid-cols-2">
              <Panel title="Dues by class" description="Billed and collected per class, highest outstanding first" bodyClassName="p-0 pt-0">
                {!data?.byClass.length ? <EmptyState title="No class data yet" /> : (
                  <div className="overflow-x-auto">
                    <table className="dt-table">
                      <thead>
                        <tr><th>Class</th><th className="text-right">Students</th><th className="text-right">Billed</th><th className="text-right">Outstanding</th><th className="w-36">Collected</th></tr>
                      </thead>
                      <tbody>
                        {data.byClass.map((c) => (
                          <tr key={c.className}>
                            <td className="font-medium">{c.className}</td>
                            <td className="text-right">{num(c.students)}</td>
                            <td className="text-right">{takaCompact(c.billed)}</td>
                            <td className={cn("text-right", c.outstanding > 0 && "text-danger")}>{takaCompact(c.outstanding)}</td>
                            <td>
                              <div className="flex items-center gap-2">
                                <Meter value={c.collectionRate} tone={c.collectionRate >= 85 ? "success" : c.collectionRate >= 60 ? "warning" : "danger"} />
                                <span className="w-11 text-right text-xs tabular">{pct(c.collectionRate)}</span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>

              <Panel title="Largest dues" description="Students with the highest outstanding balance" actions={<Link href="/admin/fees?tab=dues" className="text-xs font-medium text-primary hover:underline">Send reminders</Link>} bodyClassName="p-0 pt-0">
                {!data?.topDefaulters.length ? <EmptyState title="No dues" description="Every student is up to date." /> : (
                  <div className="overflow-x-auto">
                    <table className="dt-table">
                      <thead>
                        <tr><th>Student</th><th>Class</th><th className="text-right">Invoices</th><th className="text-right">Oldest due</th><th className="text-right">Balance</th></tr>
                      </thead>
                      <tbody>
                        {data.topDefaulters.map((d) => (
                          <tr key={d.studentId}>
                            <td>
                              <span className="block font-medium">{d.name}</span>
                              <span className="block text-xs text-muted-foreground">{d.studentCode}</span>
                            </td>
                            <td className="text-muted-foreground">{d.className || "—"}</td>
                            <td className="text-right">{num(d.invoices)}</td>
                            <td className="text-right">
                              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", d.daysOverdue > 60 ? "bg-danger-bg text-danger" : d.daysOverdue > 0 ? "bg-warning-bg text-warning" : "bg-muted text-muted-foreground")}>
                                {d.daysOverdue > 0 ? `${d.daysOverdue} days` : "not due"}
                              </span>
                            </td>
                            <td className="text-right font-semibold">{taka(d.balance)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            </div>
          </>
        )}
      </PageBody>
    </>
  );
}
