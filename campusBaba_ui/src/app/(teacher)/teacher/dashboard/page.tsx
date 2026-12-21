"use client";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Briefcase, CalendarCheck, ClipboardCheck, Clock, FilePen, FileText } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ChartTooltip, EmptyState, KpiCard, PageBody, Panel, SkeletonBlock } from "@/components/kit";
import { useRoutines } from "@/hooks/useRoutines";
import { useExams } from "@/hooks/useExams";
import { useAuth } from "@/hooks/useAuth";
import { useHydrated } from "@/hooks/useHydrated";
import { greeting } from "@/lib/format";
import { cn } from "@/lib/utils";

const DAYS = ["saturday", "sunday", "monday", "tuesday", "wednesday", "thursday", "friday"];
const toMin = (t?: string) => {
  const [h, m] = String(t || "").split(":").map(Number);
  return Number.isFinite(h) ? h * 60 + (m || 0) : 0;
};

export default function TeacherDashboard() {
  const hydrated = useHydrated();
  const { t } = useTranslation();
  const { user } = useAuth();
  const { routines, loading: rLoading } = useRoutines();
  const { exams, loading: eLoading } = useExams();
  const todayName = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "Asia/Dhaka" }).format(new Date()).toLowerCase();
  const nowMin = (() => {
    const p = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Dhaka" }).format(new Date());
    return toMin(p);
  })();
  const todayRoutines = routines.filter((r) => r.dayOfWeek?.toLowerCase() === todayName).sort((a, b) => toMin(a.startTime) - toMin(b.startTime));
  const upcomingExams = exams.filter((e) => e.status === "scheduled" || e.status === "ongoing");
  const weekly = DAYS.map((d) => ({ day: d.slice(0, 3).replace(/^./, (c) => c.toUpperCase()), key: d, classes: routines.filter((r) => r.dayOfWeek?.toLowerCase() === d).length }));
  const nextClass = todayRoutines.find((r) => toMin(r.startTime) >= nowMin);
  const firstName = (user?.name || "").split(" ")[0];

  return (
    <>
      <Header title={t("teacherPortal.dashboard.title")} />
      <PageBody>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">{hydrated ? greeting() : "Welcome"}{firstName ? `, ${firstName}` : ""}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {nextClass ? <>Next class: <span className="font-medium text-foreground">{nextClass.subject}</span> at {nextClass.startTime}</> : todayRoutines.length ? "No more classes today." : "No classes scheduled today."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm"><Link href="/teacher/attendance"><CalendarCheck className="size-4" /> Mark attendance</Link></Button>
            <Button asChild size="sm" variant="outline"><Link href="/teacher/exams/marks"><ClipboardCheck className="size-4" /> Enter marks</Link></Button>
            <Button asChild size="sm" variant="outline"><Link href="/teacher/materials"><FileText className="size-4" /> Lecture sheets</Link></Button>
            <Button asChild size="sm" variant="ghost"><Link href="/teacher/hr"><Briefcase className="size-4" /> Leave & payslips</Link></Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <KpiCard label={t("teacherPortal.dashboard.myClassesToday")} value={String(todayRoutines.length)} hint={nextClass ? `Next at ${nextClass.startTime}` : "Done for today"} icon={Clock} tone="primary" loading={rLoading} />
          <KpiCard label={t("teacherPortal.dashboard.totalRoutines")} value={String(routines.length)} hint="Classes per week" icon={CalendarCheck} tone="info" loading={rLoading} />
          <KpiCard label={t("teacherPortal.dashboard.upcomingExams")} value={String(upcomingExams.length)} hint="Scheduled or running" icon={FilePen} tone="warning" loading={eLoading} />
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          <Panel className="xl:col-span-2" title={t("teacherPortal.dashboard.todaysSchedule")} description={hydrated ? new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Dhaka" }).format(new Date()) : undefined}>
            {rLoading ? <div className="space-y-2">{[0, 1, 2].map((i) => <SkeletonBlock key={i} className="h-14 w-full" />)}</div> : todayRoutines.length === 0 ? (
              <EmptyState icon={Clock} title={t("teacherPortal.dashboard.noClassesToday")} />
            ) : (
              <ol className="relative space-y-2 border-l pl-5">
                {todayRoutines.map((r, i) => {
                  const live = nowMin >= toMin(r.startTime) && nowMin < toMin(r.endTime);
                  const past = nowMin >= toMin(r.endTime);
                  return (
                    <li key={i} className="relative">
                      <span className={cn("absolute -left-[26px] top-4 size-3 rounded-full border-2 border-background", live ? "bg-success" : past ? "bg-muted-foreground/40" : "bg-primary")} />
                      <div className={cn("flex items-center justify-between gap-3 rounded-lg border px-4 py-3", live && "border-success/40 bg-success-bg/40", past && "opacity-60")}>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{r.subject}</span>
                          <span className="block text-xs text-muted-foreground">{(r.classRoomId as { name?: string })?.name ?? ""}</span>
                        </span>
                        <span className="flex items-center gap-2">
                          {live && <Badge className="bg-success text-white">Now</Badge>}
                          <span className="text-xs font-medium tabular text-muted-foreground">{r.startTime}–{r.endTime}</span>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Panel>

          <Panel title="Weekly load" description="Classes per day">
            {rLoading ? <SkeletonBlock className="h-56 w-full" /> : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weekly} margin={{ top: 5, right: 0, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="day" tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
                    <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltip />} />
                    <Bar dataKey="classes" name="Classes" radius={[4, 4, 0, 0]} maxBarSize={28}>
                      {weekly.map((w) => <Cell key={w.key} fill={w.key === todayName ? "var(--chart-1)" : "var(--chart-6)"} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>
        </div>

        <Panel title={t("teacherPortal.dashboard.upcomingExams")} actions={<Link href="/teacher/exams" className="text-xs font-medium text-primary hover:underline">All exams</Link>}>
          {eLoading ? <SkeletonBlock className="h-24 w-full" /> : upcomingExams.length === 0 ? <EmptyState icon={FilePen} title={t("teacherPortal.dashboard.noUpcomingExams")} /> : (
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {upcomingExams.slice(0, 6).map((e) => (
                <div key={e._id} className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{e.name}</span>
                    <span className="block text-xs capitalize text-muted-foreground">{e.examType} · {new Date(e.date).toLocaleDateString("en-GB")}</span>
                  </span>
                  <Badge variant={e.status === "ongoing" ? "default" : "secondary"} className="capitalize">{e.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </PageBody>
    </>
  );
}
