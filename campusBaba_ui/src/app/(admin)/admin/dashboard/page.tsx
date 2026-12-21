"use client";
import { useState } from "react";
import Link from "next/link";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell,
} from "recharts";
import {
  AlertTriangle, ArrowRight, Banknote, CalendarCheck, CircleAlert, Clock, GraduationCap, Info, MessageSquare,
  Percent, Receipt, UserPlus, Users, Wallet,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { RegisterUserModal } from "@/components/reusable/RegisterUserModal";
import { ChartTooltip, EmptyState, KpiCard, Legend, Meter, PageBody, Panel, SERIES, SkeletonBlock } from "@/components/kit";
import { useOverviewAnalytics } from "@/hooks/useAnalytics";
import { useApi } from "@/hooks/useApi";
import { useAuth } from "@/hooks/useAuth";
import { useHydrated } from "@/hooks/useHydrated";
import { DemoWorkspaceBanner } from "@/components/demo/DemoWorkspaceBanner";
import { dayLabel, greeting, monthLabel, num, pct, taka, takaCompact } from "@/lib/format";
import { cn } from "@/lib/utils";

interface ScheduleRaw {
  _id: string;
  subject: string;
  startTime: string;
  endTime: string;
  classRoomId?: { name: string; roomNumber: string };
  teacherId?: { firstName: string; lastName: string };
}

const AGING_COLORS: Record<string, string> = {
  current: "var(--chart-2)",
  "1-30": "var(--chart-3)",
  "31-60": "var(--chart-5)",
  "61-90": "var(--chart-4)",
  "90+": "var(--danger)",
};
const AGING_LABEL: Record<string, string> = { current: "Not yet due", "1-30": "1–30 days", "31-60": "31–60 days", "61-90": "61–90 days", "90+": "90+ days" };
const STAGE_LABEL: Record<string, string> = { new: "New enquiries", contacted: "Contacted", visited: "Visited", test_scheduled: "Admission test", admitted: "Admitted", lost: "Lost" };

export default function AdminDashboard() {
  const hydrated = useHydrated();
  const { user } = useAuth();
  const { data, isLoading, isError, error, refetch } = useOverviewAnalytics();
  const schedule = useApi<ScheduleRaw[]>("/dashboard/todays-schedule");
  const [registerOpen, setRegisterOpen] = useState(false);

  const fin = data?.finance;
  const series = fin?.series ?? [];
  const daily = (fin?.dailyCollections ?? []).map((d) => ({ ...d, v: d.amount }));
  const attTrend = (data?.attendance.trend ?? []).map((d) => ({ ...d, v: d.rate }));
  const funnel = (data?.admissions.funnel ?? []).filter((f) => f.stage !== "lost");
  const maxFunnel = Math.max(1, ...funnel.map((f) => f.count));
  const agingTotal = (fin?.aging ?? []).reduce((s, a) => s + a.amount, 0);
  const todayStr = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka" }).format(new Date());
  const firstName = (user?.name || "").split(" ")[0];

  return (
    <>
      <Header title="Dashboard" />
      <PageBody>
        <DemoWorkspaceBanner />
        {/* Greeting + quick actions */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground">{hydrated ? todayStr : "\u00a0"}</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight">
              {hydrated ? greeting() : "Welcome"}
              {firstName ? `, ${firstName}` : ""}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">Here is how your institution is doing today.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm">
              <Link href="/admin/fees"><Receipt className="size-4" /> Collect fee</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/admin/admissions"><UserPlus className="size-4" /> New admission</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/admin/attendance"><CalendarCheck className="size-4" /> Attendance</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/admin/comms"><MessageSquare className="size-4" /> Send SMS</Link>
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setRegisterOpen(true)}>
              <Users className="size-4" /> Register user
            </Button>
          </div>
        </div>
        <RegisterUserModal open={registerOpen} onClose={() => setRegisterOpen(false)} />

        {isError && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-bg px-4 py-3 text-sm text-danger">
            <span className="flex items-center gap-2">
              <CircleAlert className="size-4 shrink-0" />
              <span>
                Could not load the dashboard figures.
                {error instanceof Error && error.message ? ` (${error.message})` : ""}
              </span>
            </span>
            <Button size="sm" variant="outline" onClick={() => refetch()}>Retry</Button>
          </div>
        )}

        {/* Alerts */}
        {!!data?.alerts.length && (
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
            {data.alerts.map((a) => (
              <Link
                key={a.text}
                href={a.href}
                className={cn(
                  "group flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm transition-colors",
                  a.level === "critical" && "border-danger/30 bg-danger-bg text-danger",
                  a.level === "warning" && "border-warning/30 bg-warning-bg text-warning",
                  a.level === "info" && "border-info/25 bg-info-bg text-info"
                )}
              >
                {a.level === "info" ? <Info className="size-4 shrink-0" /> : <AlertTriangle className="size-4 shrink-0" />}
                <span className="flex-1 font-medium">{a.text}</span>
                <ArrowRight className="size-3.5 opacity-60 transition-transform group-hover:translate-x-0.5" />
              </Link>
            ))}
          </div>
        )}

        {/* KPIs */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Collected this month"
            value={takaCompact(fin?.collectedThisMonth)}
            delta={fin?.collectedChange}
            hint={fin ? `Billed ${takaCompact(fin.billedThisMonth)} · net ${takaCompact(fin.netThisMonth)}` : undefined}
            icon={Banknote}
            tone="success"
            spark={daily}
            loading={isLoading}
            href="/admin/reports/finance"
          />
          <KpiCard
            label="Outstanding dues"
            value={takaCompact(fin?.outstanding)}
            hint={fin ? `${takaCompact(fin.overdue)} overdue · ${takaCompact(fin.dueNext7Days)} due in 7 days` : undefined}
            icon={Wallet}
            tone={fin && fin.outstanding > 0 && fin.overdue / Math.max(1, fin.outstanding) > 0.4 ? "danger" : "warning"}
            loading={isLoading}
            href="/admin/fees?tab=dues"
          />
          <KpiCard
            label="Collection rate (this month)"
            value={pct(fin?.collectionRateThisMonth)}
            hint="Share of this month's invoices already paid"
            icon={Percent}
            tone="primary"
            spark={series.map((s) => ({ v: s.collectionRate }))}
            loading={isLoading}
          />
          <KpiCard
            label="Active students"
            value={num(data?.people.activeStudents)}
            delta={data?.people.newStudentsChange}
            hint={data ? `${num(data.people.newStudentsThisMonth)} new this month · ${num(data.people.teachers)} teachers (1:${data.people.studentTeacherRatio || "–"})` : undefined}
            icon={GraduationCap}
            tone="info"
            loading={isLoading}
            href="/admin/students"
          />
        </div>

        {/* Revenue vs expenses + aging */}
        <div className="grid gap-4 xl:grid-cols-3">
          <Panel
            className="xl:col-span-2"
            title="Revenue, collections and expenses"
            description="Last 6 months · billed vs collected vs spent, with net cash"
            actions={<Link href="/admin/reports/finance" className="text-xs font-medium text-primary hover:underline">Full analysis</Link>}
          >
            {isLoading ? (
              <SkeletonBlock className="h-72 w-full" />
            ) : series.every((s) => !s.billed && !s.collected && !s.expenses) ? (
              <EmptyState title="No financial activity yet" description="Generate invoices from fee structures and record collections to see trends here." action={<Button asChild size="sm"><Link href="/admin/fees">Open fees</Link></Button>} />
            ) : (
              <>
                <Legend items={[{ label: "Billed", color: SERIES[0] }, { label: "Collected", color: SERIES[1] }, { label: "Expenses", color: SERIES[3] }, { label: "Net cash", color: "var(--foreground)", dashed: true }]} />
                <div className="mt-3 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={series} margin={{ top: 5, right: 5, bottom: 0, left: 0 }} barGap={2}>
                      <CartesianGrid vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="month" tickFormatter={(m) => monthLabel(m)} tickLine={false} axisLine={false} />
                      <YAxis tickFormatter={(v) => takaCompact(v)} tickLine={false} axisLine={false} width={64} />
                      <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltip formatValue={(v) => taka(v)} formatLabel={(m) => monthLabel(m, true)} />} />
                      <Bar dataKey="billed" name="Billed" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={22} />
                      <Bar dataKey="collected" name="Collected" fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={22} />
                      <Bar dataKey="expenses" name="Expenses" fill={SERIES[3]} radius={[4, 4, 0, 0]} maxBarSize={22} />
                      <Line dataKey="net" name="Net cash" stroke="var(--foreground)" strokeDasharray="5 4" strokeWidth={1.75} dot={{ r: 2.5 }} type="monotone" />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </Panel>

          <Panel title="Receivables aging" description={`${takaCompact(agingTotal)} outstanding by how late it is`} actions={<Link href="/admin/fees?tab=dues" className="text-xs font-medium text-primary hover:underline">Dues</Link>}>
            {isLoading ? (
              <SkeletonBlock className="h-72 w-full" />
            ) : agingTotal <= 0 ? (
              <EmptyState title="No outstanding dues" description="Every invoice is paid. Nice." />
            ) : (
              <div className="space-y-4">
                <div className="flex h-3 overflow-hidden rounded-full bg-muted">
                  {fin!.aging.map((a) => (
                    <div key={a.bucket} style={{ width: `${(a.amount / agingTotal) * 100}%`, background: AGING_COLORS[a.bucket] }} title={`${AGING_LABEL[a.bucket]}: ${taka(a.amount)}`} />
                  ))}
                </div>
                <ul className="space-y-2.5">
                  {fin!.aging.map((a) => (
                    <li key={a.bucket} className="flex items-center gap-3 text-sm">
                      <span className="size-2.5 rounded-sm" style={{ background: AGING_COLORS[a.bucket] }} />
                      <span className="flex-1 text-muted-foreground">{AGING_LABEL[a.bucket]}</span>
                      <span className="text-xs text-muted-foreground tabular">{num(a.count)} inv.</span>
                      <span className="w-24 text-right font-medium tabular">{takaCompact(a.amount)}</span>
                    </li>
                  ))}
                </ul>
                <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                  {pct((fin!.overdue / Math.max(1, fin!.outstanding)) * 100)} of dues are past their due date. Older dues are harder to recover, so follow up on the 31+ day buckets first.
                </p>
              </div>
            )}
          </Panel>
        </div>

        {/* Collections, attendance, admissions */}
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          <Panel title="Daily collections" description={`Last 30 days · ${taka(daily.reduce((a, d) => a + d.amount, 0))} received`}>
            {isLoading ? (
              <SkeletonBlock className="h-52 w-full" />
            ) : !daily.some((d) => d.amount > 0) ? (
              <EmptyState title="No collections in the last 30 days" description="Receipts recorded at the counter or paid online will appear here day by day." />
            ) : (
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={daily} margin={{ top: 5, right: 12, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="date" tickFormatter={dayLabel} tickLine={false} axisLine={false} interval={6} />
                    <YAxis tickFormatter={(v) => takaCompact(v)} tickLine={false} axisLine={false} width={56} />
                    <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltip formatValue={(v) => taka(v)} formatLabel={dayLabel} />} />
                    <Bar dataKey="amount" name="Collected" fill={SERIES[1]} radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>

          <Panel
            title="Attendance"
            description={
              data?.attendance.todayRate !== null && data?.attendance.todayRate !== undefined
                ? `Today ${pct(data.attendance.todayRate)} (${num(data.attendance.todayPresent)}/${num(data.attendance.todayTotal)}) · 30-day average ${pct(data.attendance.avg30)}`
                : "Not marked yet today"
            }
            actions={<Link href="/admin/attendance" className="text-xs font-medium text-primary hover:underline">Open</Link>}
          >
            {isLoading ? (
              <SkeletonBlock className="h-52 w-full" />
            ) : attTrend.length < 2 ? (
              <EmptyState icon={CalendarCheck} title="Not enough attendance data" description="The trend appears after two days of marked attendance." />
            ) : (
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={attTrend} margin={{ top: 5, right: 0, bottom: 0, left: 0 }}>
                    <defs>
                      <linearGradient id="attFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.3} />
                        <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="date" tickFormatter={dayLabel} tickLine={false} axisLine={false} minTickGap={24} />
                    <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tickLine={false} axisLine={false} width={44} ticks={[0, 25, 50, 75, 100]} />
                    <Tooltip content={<ChartTooltip formatValue={(v) => pct(v)} formatLabel={dayLabel} />} />
                    <Area dataKey="rate" name="Present" type="monotone" stroke="var(--chart-1)" strokeWidth={2} fill="url(#attFill)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>

          <Panel
            title="Admissions funnel"
            description={data ? `${num(data.admissions.openLeads)} open leads · ${pct(data.admissions.conversion90)} converted in 90 days` : undefined}
            actions={<Link href="/admin/admissions" className="text-xs font-medium text-primary hover:underline">CRM</Link>}
            className="lg:col-span-2 xl:col-span-1"
          >
            {isLoading ? (
              <SkeletonBlock className="h-52 w-full" />
            ) : funnel.every((f) => !f.count) ? (
              <EmptyState icon={UserPlus} title="No enquiries yet" description="Add walk-in or phone enquiries, or share your online admission form." action={<Button asChild size="sm" variant="outline"><Link href="/admin/admissions">Add enquiry</Link></Button>} />
            ) : (
              <ul className="space-y-3">
                {funnel.map((f, i) => (
                  <li key={f.stage}>
                    <div className="mb-1 flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">{STAGE_LABEL[f.stage] || f.stage}</span>
                      <span className="font-medium tabular">{num(f.count)}</span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full" style={{ width: `${(f.count / maxFunnel) * 100}%`, background: SERIES[i % SERIES.length] }} />
                    </div>
                  </li>
                ))}
                {!!data?.admissions.followUpsDue && (
                  <li className="pt-1 text-xs text-warning">{num(data.admissions.followUpsDue)} follow-up(s) are due today.</li>
                )}
              </ul>
            )}
          </Panel>
        </div>

        {/* Collection rate by month + today's schedule */}
        <div className="grid gap-4 xl:grid-cols-3">
          <Panel title="Collection rate by billing month" description="How much of each month's invoices has been paid so far" className="xl:col-span-2">
            {isLoading ? (
              <SkeletonBlock className="h-56 w-full" />
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={series} margin={{ top: 5, right: 0, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="month" tickFormatter={(m) => monthLabel(m)} tickLine={false} axisLine={false} />
                    <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tickLine={false} axisLine={false} width={44} ticks={[0, 25, 50, 75, 100]} />
                    <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltip formatValue={(v) => pct(v)} formatLabel={(m) => monthLabel(m, true)} />} />
                    <Bar dataKey="collectionRate" name="Paid" radius={[4, 4, 0, 0]} maxBarSize={36}>
                      {series.map((s) => (
                        <Cell key={s.month} fill={s.collectionRate >= 85 ? "var(--success)" : s.collectionRate >= 60 ? "var(--warning)" : "var(--danger)"} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>

          <Panel title="Today's classes" description={`${num(schedule.data?.length || 0)} scheduled`} actions={<Link href="/admin/routines" className="text-xs font-medium text-primary hover:underline">Routines</Link>}>
            {schedule.loading ? (
              <div className="space-y-2">{[0, 1, 2].map((i) => <SkeletonBlock key={i} className="h-12 w-full" />)}</div>
            ) : !schedule.data?.length ? (
              <EmptyState icon={Clock} title="No classes today" />
            ) : (
              <ul className="-mx-1 max-h-64 space-y-1 overflow-y-auto">
                {schedule.data.slice(0, 12).map((s) => (
                  <li key={s._id} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted/60">
                    <span className="w-24 shrink-0 text-xs font-medium tabular text-muted-foreground">{s.startTime}–{s.endTime}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{s.subject}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {s.classRoomId?.name || "—"}
                        {s.teacherId ? ` · ${s.teacherId.firstName} ${s.teacherId.lastName}` : ""}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        {data?.smsCredits !== null && data?.smsCredits !== undefined && (
          <Panel>
            <div className="flex flex-wrap items-center gap-4">
              <span className="grid size-9 place-items-center rounded-lg bg-primary-soft text-primary"><MessageSquare className="size-4" /></span>
              <div className="min-w-[10rem] flex-1">
                <p className="text-sm font-medium">SMS balance</p>
                <p className="text-xs text-muted-foreground">{num(data.smsCredits)} credits left for receipts, absence alerts and reminders</p>
              </div>
              <Meter value={Math.min(100, (data.smsCredits / 2000) * 100)} tone={data.smsCredits < 100 ? "danger" : data.smsCredits < 500 ? "warning" : "success"} className="max-w-xs" />
              <Button asChild size="sm" variant="outline"><Link href="/admin/comms">Manage</Link></Button>
            </div>
          </Panel>
        )}
      </PageBody>
    </>
  );
}
