"use client";
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Header } from "@/components/layout/Header";
import Link from "next/link";
import { ChartTooltip, EmptyState, KpiCard, PageBody, Panel } from "@/components/kit";
import { FeeInvoicesCard } from "@/components/fees/FeeInvoicesCard";
import { greeting, pct } from "@/lib/format";
import { usePayments } from "@/hooks/usePayments";
import { useAttendance } from "@/hooks/useAttendance";
import { useStudents } from "@/hooks/useStudents";
import { useExams } from "@/hooks/useExams";
import { useExamMarks } from "@/hooks/useExamMarks";
import { useRoutines } from "@/hooks/useRoutines";
import { useAuth } from "@/hooks/useAuth";
import { useHydrated } from "@/hooks/useHydrated";
import { CreditCard, CalendarCheck, BookOpen, FileCheck } from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Badge } from "@/components/ui/badge";

export default function StudentDashboard() {
  const hydrated = useHydrated();
    const { t } = useTranslation();
    const { referenceId } = useAuth();
    const { student, loading: sLoading, fetchStudent } = useStudents();
    const { payments, loading: pLoading, fetchStudentPayments } = usePayments({}, false);
    const { attendances, loading: aLoading, fetchAttendances } = useAttendance({}, false);
    const { exams, fetchExamsByClassRooms } = useExams({}, false);
    const { marks, fetchStudentExamResults } = useExamMarks();
    const { routines, fetchRoutinesByClassRoom } = useRoutines({}, false);

    // Load student profile
    useEffect(() => {
        if (!referenceId) return;
        fetchStudent(referenceId);
    }, [referenceId, fetchStudent]);

    // Load related data once student is loaded
    useEffect(() => {
        if (!student || !student._id) return;

        fetchStudentPayments(student._id);
        fetchAttendances({ studentId: student._id, limit: 200 });
        fetchStudentExamResults(student._id);

        const classRoomId = typeof student.classRoomId === "string"
            ? student.classRoomId
            : (student.classRoomId as { _id?: string })?._id;

        if (classRoomId) {
            fetchExamsByClassRooms([classRoomId]);
            fetchRoutinesByClassRoom(classRoomId);
        }
    }, [student, fetchStudentPayments, fetchAttendances, fetchStudentExamResults, fetchExamsByClassRooms, fetchRoutinesByClassRoom]);

    const classroomName = student
        ? (student.classRoomId as { name?: string })?.name ?? "—"
        : "—";

    const totalPaid = payments.filter((p) => p.paymentStatus === "paid").reduce((acc, p) => acc + p.amount, 0);
    const pendingAmount = payments.filter((p) => p.paymentStatus !== "paid").reduce((acc, p) => acc + p.amount, 0);
    const presentDays = attendances.filter((a) => a.status === "present" || a.status === "late").length;
    const totalDays = attendances.length;
    const attendanceRate = totalDays > 0 ? Math.round((presentDays / totalDays) * 100) : null;
    const upcomingExams = exams.filter((e) => e.status === "scheduled").length;

    // Calculate marks
    const validMarks = marks.filter((m) => (m.examId as { totalMarks?: number })?.totalMarks);
    const obtainedSum = validMarks.reduce((acc, m) => acc + m.marksObtained, 0);
    const totalPossibleSum = validMarks.reduce((acc, m) => acc + ((m.examId as { totalMarks?: number })?.totalMarks ?? 100), 0);
    const avgScore = totalPossibleSum > 0 ? Math.round((obtainedSum / totalPossibleSum) * 100) : null;

    const uniqueSubjects = [...new Set(routines.map((r) => r.subject).filter(Boolean))];

    // Chart data for attendance
    const attendanceChartData = useMemo(() => {
        if (!attendances.length) return [];
        const monthlyStats = attendances.reduce((acc, curr) => {
            const month = new Date(curr.date).toLocaleDateString('default', { month: 'short' });
            if (!acc[month]) acc[month] = { present: 0, absent: 0, total: 0 };
            acc[month].total++;
            if (curr.status === 'present' || curr.status === 'late') acc[month].present++;
            else acc[month].absent++;
            return acc;
        }, {} as Record<string, { present: number; absent: number; total: number }>);

        return Object.entries(monthlyStats).map(([name, data]) => ({
            name,
            Attendance: Math.round((data.present / data.total) * 100),
        }));
    }, [attendances]);

    const loading = sLoading || pLoading || aLoading;

    const nextExams = exams.filter((e) => e.status === "scheduled").slice(0, 4);
    const recentMarks = marks.slice(0, 6);

    return (
        <>
            <Header title={t("studentPortal.dashboard.title")} />
            <PageBody>
                <div>
                    <h2 className="text-2xl font-semibold tracking-tight">{hydrated ? greeting() : "Welcome"}{student?.firstName ? `, ${student.firstName}` : ""}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{classroomName !== "—" ? `${classroomName}` : "Your classes"}{student?.studentId ? ` · ID ${student.studentId}` : ""}</p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <KpiCard label={t("studentPortal.dashboard.attendance", "Attendance")} value={attendanceRate !== null ? `${attendanceRate}%` : "—"} hint={`${presentDays} of ${totalDays} days present`} icon={CalendarCheck} tone={attendanceRate !== null && attendanceRate < 75 ? "danger" : "success"} loading={loading && !student} />
                    <KpiCard label={t("studentPortal.dashboard.avgScore", "Average score")} value={avgScore !== null ? `${avgScore}%` : "—"} hint={`${marks.length} results`} icon={BookOpen} tone="primary" loading={loading && !student} />
                    <KpiCard label={t("studentPortal.dashboard.upcomingExams", "Upcoming exams")} value={String(upcomingExams)} hint={`${uniqueSubjects.length} subjects`} icon={FileCheck} tone="warning" loading={loading && !student} />
                    <KpiCard label={t("studentPortal.dashboard.totalPaid", "Fees paid")} value={formatCurrency(totalPaid)} hint={pendingAmount > 0 ? `${formatCurrency(pendingAmount)} pending` : "All clear"} icon={CreditCard} tone={pendingAmount > 0 ? "danger" : "info"} loading={pLoading} />
                </div>

                <FeeInvoicesCard studentId={student?._id} />

                <div className="grid gap-4 xl:grid-cols-3">
                    <Panel className="xl:col-span-2" title="Attendance by month">
                        {aLoading ? <div className="skeleton h-56 w-full" /> : attendanceChartData.length === 0 ? <EmptyState icon={CalendarCheck} title="No attendance yet" /> : (
                            <div className="h-56">
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={attendanceChartData} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
                                        <defs>
                                            <linearGradient id="sAtt" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.3} />
                                                <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid vertical={false} strokeDasharray="3 3" />
                                        <XAxis dataKey="name" tickLine={false} axisLine={false} />
                                        <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tickLine={false} axisLine={false} width={40} />
                                        <Tooltip content={<ChartTooltip formatValue={(v) => pct(v)} />} />
                                        <Area type="monotone" dataKey="Attendance" stroke="var(--chart-1)" strokeWidth={2} fill="url(#sAtt)" dot={{ r: 3 }} />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                    </Panel>
                    <Panel title="Upcoming exams" actions={<Link href="/student/exams" className="text-xs font-medium text-primary hover:underline">Schedule</Link>}>
                        {nextExams.length === 0 ? <EmptyState icon={FileCheck} title="No upcoming exams" /> : (
                            <ul className="space-y-2">
                                {nextExams.map((e) => (
                                    <li key={e._id} className="rounded-lg border px-3 py-2">
                                        <span className="block truncate text-sm font-medium">{e.name}</span>
                                        <span className="block text-xs text-muted-foreground">{formatDate(e.date)}{e.startTime ? ` · ${e.startTime}` : ""}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Panel>
                </div>

                <Panel title="Recent results" actions={<Link href="/student/exams/marks" className="text-xs font-medium text-primary hover:underline">All results</Link>}>
                    {recentMarks.length === 0 ? <EmptyState icon={BookOpen} title="No published results yet" /> : (
                        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                            {recentMarks.map((m, i) => {
                                const total = (m.examId as { totalMarks?: number })?.totalMarks ?? 100;
                                const share = Math.round((m.marksObtained / total) * 100);
                                return (
                                    <div key={i} className="flex items-center gap-3 rounded-lg border px-3 py-2.5">
                                        <span className="min-w-0 flex-1 truncate text-sm">{(m.examId as { name?: string })?.name || "Exam"}</span>
                                        <span className="text-sm font-medium tabular">{m.marksObtained}/{total}</span>
                                        <Badge variant={share >= 80 ? "default" : share >= 40 ? "secondary" : "destructive"}>{m.grade || `${share}%`}</Badge>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </Panel>
            </PageBody>
        </>
    );
}
