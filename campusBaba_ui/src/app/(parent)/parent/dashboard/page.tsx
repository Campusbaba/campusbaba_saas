"use client";
import { useEffect, useMemo, useState } from "react";
import { Header } from "@/components/layout/Header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { ChartTooltip, EmptyState, KpiCard, PageBody, Panel } from "@/components/kit";
import { FeeInvoicesCard } from "@/components/fees/FeeInvoicesCard";
import { greeting, pct } from "@/lib/format";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePayments } from "@/hooks/usePayments";
import { useAttendance } from "@/hooks/useAttendance";
import { useParents } from "@/hooks/useParents";
import { useExams } from "@/hooks/useExams";
import { useExamMarks } from "@/hooks/useExamMarks";
import { useRoutines } from "@/hooks/useRoutines";
import { useAuth } from "@/hooks/useAuth";
import { useHydrated } from "@/hooks/useHydrated";
import { useTranslation } from "react-i18next";
import { CreditCard, CalendarCheck, GraduationCap, BookOpen, FileCheck } from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";
import { buildMonthlyChartData } from "@/utils/attendanceChart";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export default function ParentDashboard() {
  const hydrated = useHydrated();
    const { referenceId } = useAuth();
    const { children, childrenLoading, fetchChildren } = useParents({}, false);
    const { payments, loading: pLoading, fetchStudentPayments } = usePayments({}, false);
    const { attendances, loading: aLoading, fetchAttendances } = useAttendance({}, false);
    const { exams, fetchExamsByClassRooms } = useExams({}, false);
    const { marks, fetchStudentExamResults } = useExamMarks();
    const { routines, fetchRoutinesByClassRoom } = useRoutines({}, false);
    const { t } = useTranslation();
    const [selectedStudentId, setSelectedStudentId] = useState<string>("");

    // Load children, default to first child
    useEffect(() => {
        if (!referenceId) return;
        fetchChildren(referenceId).then((kids) => {
            if (kids.length > 0) setSelectedStudentId(kids[0]._id);
        });
    }, [referenceId, fetchChildren]);

    // Re-fetch all data whenever selected child changes
    useEffect(() => {
        if (!selectedStudentId || children.length === 0) return;
        const student = children.find((c) => c._id === selectedStudentId);
        if (!student) return;

        fetchStudentPayments(selectedStudentId);
        fetchAttendances({ studentId: selectedStudentId, limit: 200 });
        fetchStudentExamResults(selectedStudentId);

        const classRoomId = typeof student.classRoomId === "string"
            ? student.classRoomId
            : (student.classRoomId as { _id?: string })?._id;
        if (classRoomId) {
            fetchExamsByClassRooms([classRoomId]);
            fetchRoutinesByClassRoom(classRoomId);
        }
    }, [selectedStudentId, children, fetchStudentPayments, fetchAttendances, fetchStudentExamResults, fetchExamsByClassRooms, fetchRoutinesByClassRoom]);

    const selectedStudent = children.find((c) => c._id === selectedStudentId);
    const classroomName = selectedStudent
        ? (selectedStudent.classRoomId as { name?: string })?.name ?? "—"
        : "—";

    const totalPaid = payments.filter((p) => p.paymentStatus === "paid").reduce((acc, p) => acc + p.amount, 0);
    const pendingAmount = payments.filter((p) => p.paymentStatus !== "paid").reduce((acc, p) => acc + p.amount, 0);
    const presentDays = attendances.filter((a) => a.status === "present" || a.status === "late").length;
    const totalDays = attendances.length;
    const attendanceRate = totalDays > 0 ? Math.round((presentDays / totalDays) * 100) : null;
    const upcomingExams = exams.filter((e) => e.status === "scheduled").length;
    const validMarks = marks.filter((m) => (m.examId as { totalMarks?: number })?.totalMarks);
    const avgMarks = validMarks.length > 0
        ? Math.round(validMarks.reduce((acc, m) => acc + (m.marksObtained / ((m.examId as { totalMarks?: number })?.totalMarks ?? 100)) * 100, 0) / validMarks.length)
        : null;
    const uniqueSubjects = [...new Set(routines.map((r) => r.subject).filter(Boolean))];

    const monthlyChartData = useMemo(() => buildMonthlyChartData(attendances), [attendances]);

    const recentMarks = marks.slice(0, 5);
    const nextExams = exams.filter((e) => e.status === "scheduled").slice(0, 4);

    return (
        <>
            <Header title={t("parentPortal.dashboard.title")} />
            <PageBody>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <h2 className="text-2xl font-semibold tracking-tight">{hydrated ? greeting() : "Welcome"}</h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                            {selectedStudent ? <>Here is how <span className="font-medium text-foreground">{selectedStudent.firstName}</span> is doing{classroomName !== "—" ? ` in ${classroomName}` : ""}.</> : "Your children's progress at a glance."}
                        </p>
                    </div>
                    {children.length > 1 && (
                        <div className="flex items-center gap-2">
                            <span className="text-sm text-muted-foreground">{t("parentPortal.dashboard.viewingStatsFor")}</span>
                            <Select value={selectedStudentId} onValueChange={setSelectedStudentId}>
                                <SelectTrigger className="w-52 bg-card"><SelectValue placeholder={t("parentPortal.dashboard.selectChild")} /></SelectTrigger>
                                <SelectContent>
                                    {children.map((c) => (
                                        <SelectItem key={c._id} value={c._id}>{c.firstName} {c.lastName}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <KpiCard label={t("parentPortal.dashboard.attendance")} value={attendanceRate !== null ? `${attendanceRate}%` : "—"} hint={`${presentDays} of ${totalDays} days present`} icon={CalendarCheck} tone={attendanceRate !== null && attendanceRate < 75 ? "danger" : "success"} loading={childrenLoading || aLoading} />
                    <KpiCard label={t("parentPortal.dashboard.avgMarks")} value={avgMarks !== null ? `${avgMarks}%` : "—"} hint={`${marks.length} ${t("parentPortal.dashboard.results")}`} icon={BookOpen} tone="primary" loading={childrenLoading} />
                    <KpiCard label={t("parentPortal.dashboard.upcomingExams")} value={String(upcomingExams)} hint={`${exams.length} exams this session`} icon={FileCheck} tone="warning" loading={childrenLoading} />
                    <KpiCard label={t("parentPortal.dashboard.totalPaid")} value={formatCurrency(totalPaid)} hint={pendingAmount > 0 ? `${formatCurrency(pendingAmount)} ${t("parentPortal.dashboard.pending")}` : t("parentPortal.dashboard.allClear")} icon={CreditCard} tone={pendingAmount > 0 ? "danger" : "info"} loading={pLoading} />
                </div>

                <FeeInvoicesCard studentId={selectedStudentId || undefined} />

                <div className="grid gap-4 xl:grid-cols-3">
                    <Panel className="xl:col-span-2" title={t("parentPortal.dashboard.monthlyAttendance")} description="Share of school days present, by month">
                        {aLoading ? <div className="skeleton h-56 w-full" /> : monthlyChartData.length === 0 ? <EmptyState icon={CalendarCheck} title="No attendance yet" /> : (
                            <div className="h-56">
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={monthlyChartData} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
                                        <defs>
                                            <linearGradient id="pAtt" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.3} />
                                                <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid vertical={false} strokeDasharray="3 3" />
                                        <XAxis dataKey="month" tickLine={false} axisLine={false} />
                                        <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tickLine={false} axisLine={false} width={40} />
                                        <Tooltip content={<ChartTooltip formatValue={(v) => pct(v)} />} />
                                        <Area type="monotone" dataKey="Attendance Rate" name={t("parentPortal.dashboard.attendanceRate")} stroke="var(--chart-1)" strokeWidth={2} fill="url(#pAtt)" connectNulls={false} dot={{ r: 3 }} />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                    </Panel>

                    <Panel title="Upcoming exams" actions={<Link href="/parent/exams" className="text-xs font-medium text-primary hover:underline">All exams</Link>}>
                        {nextExams.length === 0 ? <EmptyState icon={FileCheck} title="No upcoming exams" /> : (
                            <ul className="space-y-2">
                                {nextExams.map((e) => (
                                    <li key={e._id} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
                                        <span className="min-w-0">
                                            <span className="block truncate text-sm font-medium">{e.name}</span>
                                            <span className="block text-xs text-muted-foreground">{formatDate(e.date)}{e.startTime ? ` · ${e.startTime}` : ""}</span>
                                        </span>
                                        <Badge variant="secondary">{e.examType || "exam"}</Badge>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Panel>
                </div>

                <div className="grid gap-4 xl:grid-cols-2">
                    <Panel title="Recent results" actions={<Link href="/parent/exams/marks" className="text-xs font-medium text-primary hover:underline">All results</Link>}>
                        {recentMarks.length === 0 ? <EmptyState icon={BookOpen} title="No published results yet" /> : (
                            <ul className="divide-y">
                                {recentMarks.map((m, i) => {
                                    const total = (m.examId as { totalMarks?: number })?.totalMarks ?? 100;
                                    const share = Math.round((m.marksObtained / total) * 100);
                                    return (
                                        <li key={i} className="flex items-center gap-3 py-2.5">
                                            <span className="min-w-0 flex-1 truncate text-sm">{(m.examId as { name?: string })?.name || "Exam"}</span>
                                            <span className="text-sm font-medium tabular">{m.marksObtained}/{total}</span>
                                            <Badge variant={share >= 80 ? "default" : share >= 40 ? "secondary" : "destructive"}>{m.grade || `${share}%`}</Badge>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </Panel>
                    <Panel title={t("parentPortal.dashboard.recentPayments")} actions={<Link href="/parent/payments" className="text-xs font-medium text-primary hover:underline">Payments</Link>}>
                        {payments.length === 0 ? <EmptyState icon={CreditCard} title={t("parentPortal.dashboard.noPaymentsFound")} /> : (
                            <ul className="divide-y">
                                {payments.slice(0, 5).map((p, i) => (
                                    <li key={i} className="flex items-center justify-between gap-3 py-2.5">
                                        <span>
                                            <span className="block text-sm capitalize">{p.paymentType}</span>
                                            <span className="block text-xs text-muted-foreground">{formatDate(p.dueDate)}</span>
                                        </span>
                                        <span className="flex items-center gap-2">
                                            <span className="text-sm font-semibold tabular">{formatCurrency(p.amount)}</span>
                                            <Badge variant={p.paymentStatus === "paid" ? "default" : "secondary"}>{p.paymentStatus}</Badge>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Panel>
                </div>

                {uniqueSubjects.length > 0 && (
                    <Panel title={t("parentPortal.dashboard.subjects")} description={`${uniqueSubjects.length} subjects in the routine`}>
                        <div className="flex flex-wrap gap-2">
                            {uniqueSubjects.map((s) => <span key={s} className="rounded-full border bg-surface-2 px-3 py-1 text-xs">{s}</span>)}
                        </div>
                    </Panel>
                )}
                {children.length === 0 && !childrenLoading && (
                    <Panel><EmptyState icon={GraduationCap} title="No children linked to your account" description="Ask the school office to link your child to this guardian account." action={<Button asChild size="sm" variant="outline"><Link href="/parent/children">My children</Link></Button>} /></Panel>
                )}
            </PageBody>
        </>
    );
}
