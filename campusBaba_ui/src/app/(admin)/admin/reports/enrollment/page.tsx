"use client";

import { useState, useMemo } from "react";
import {
    BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
    PieChart, Pie, Cell, Legend, ResponsiveContainer,
} from "recharts";
import { ReportStatCard } from "../_components/ReportStatCard";
import { DataTable } from "@/components/datatable/DataTable";
import { type ColumnDef } from "@tanstack/react-table";
import { useStudents } from "@/hooks/useStudents";
import { Header } from "@/components/layout/Header";
import { PageBody, PageHeader } from "@/components/kit";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ClassRoom } from "@/types/viewModels";
import { useTranslation } from "react-i18next";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const GENDER_COLORS = ["var(--chart-1)", "var(--chart-5)", "var(--chart-3)"];

export default function EnrollmentReportPage() {
    const { students } = useStudents();
    const [year, setYear] = useState(new Date().getFullYear());
    const { t } = useTranslation();

    const allStudents = students ?? [];

    const monthlyData = useMemo(() =>
        MONTHS.map((month, i) => ({
            month,
            enrolled: allStudents.filter(s => {
                const d = new Date(s.enrollmentDate ?? s.createdAt);
                return d.getFullYear() === year && d.getMonth() === i;
            }).length,
        })),
        [allStudents, year]
    );

    const genderData = useMemo(() => {
        const male = allStudents.filter(s => s.gender === "male").length;
        const female = allStudents.filter(s => s.gender === "female").length;
        const other = allStudents.filter(s => s.gender === "other").length;
        return [
            { name: t("reports.male"), value: male },
            { name: t("reports.female"), value: female },
            ...(other > 0 ? [{ name: "Other", value: other }] : []),
        ];
    }, [allStudents, t]);

    const classData = useMemo(() => {
        const map: Record<string, number> = {};
        allStudents.forEach(s => {
            const cr = s.classRoomId as ClassRoom | string | undefined;
            const name = typeof cr === "object" && cr !== null ? cr.name : (cr ?? "Unassigned");
            map[name] = (map[name] ?? 0) + 1;
        });
        return Object.entries(map)
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 10);
    }, [allStudents]);

    const totalThisYear = monthlyData.reduce((s, r) => s + r.enrolled, 0);

    type EnrollRow = typeof monthlyData[0];
    const enrollColumns: ColumnDef<EnrollRow, unknown>[] = [
        { accessorKey: "month", header: t("reports.month") },
        { accessorKey: "enrolled", header: t("reports.enrolled"), cell: ({ getValue }) => <span className="text-primary font-semibold">{String(getValue())}</span> },
    ];

    const years = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i);

    return (
        <>
        <Header title={t("reports.studentEnrollmentReport")} />
        <PageBody>
            <PageHeader
                eyebrow="Reports"
                title={t("reports.studentEnrollmentReport")}
                description={t("reports.enrollmentTrends")}
                actions={
                    <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
                        <SelectTrigger className="w-28 h-9" aria-label="Year">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {years.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
                        </SelectContent>
                    </Select>
                }
            />

            {/* Stat Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <ReportStatCard title={t("reports.totalStudents")} value={allStudents.length.toLocaleString()} color="text-primary" />
                <ReportStatCard title={t("reports.enrolledIn", { year })} value={totalThisYear.toLocaleString()} />
                <ReportStatCard
                    title={t("reports.male")}
                    value={(genderData.find(g => g.name === t("reports.male"))?.value ?? 0).toLocaleString()}
                    color="text-primary"
                />
                <ReportStatCard
                    title={t("reports.female")}
                    value={(genderData.find(g => g.name === t("reports.female"))?.value ?? 0).toLocaleString()}
                    color="text-pink-400"
                />
            </div>

            {/* Charts */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                <div className="card p-4 xl:col-span-2">
                    <h3 className="text-sm font-semibold mb-4">{t("reports.monthlyEnrollments")}</h3>
                    <ResponsiveContainer width="100%" height={280}>
                        <BarChart data={monthlyData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                            <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                            <Tooltip />
                            <Bar dataKey="enrolled" fill="var(--chart-1)" radius={[4, 4, 0, 0]} name={t("reports.enrolled")} />
                        </BarChart>
                    </ResponsiveContainer>
                </div>
                <div className="card p-4">
                    <h3 className="text-sm font-semibold mb-4">{t("reports.genderDistribution")}</h3>
                    <ResponsiveContainer width="100%" height={280}>
                        <PieChart>
                            <Pie
                                data={genderData}
                                cx="50%"
                                cy="45%"
                                innerRadius={60}
                                outerRadius={90}
                                dataKey="value"
                                nameKey="name"
                            >
                                {genderData.map((_, i) => (
                                    <Cell key={i} fill={GENDER_COLORS[i % GENDER_COLORS.length]} />
                                ))}
                            </Pie>
                            <Tooltip />
                            <Legend />
                        </PieChart>
                    </ResponsiveContainer>
                </div>
            </div>

            {/* Class Distribution */}
            {classData.length > 0 && (
                <div className="card p-4">
                    <h3 className="text-sm font-semibold mb-4">{t("reports.enrollmentByClass")}</h3>
                    <ResponsiveContainer width="100%" height={220}>
                        <BarChart data={classData} layout="vertical">
                            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                            <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
                            <YAxis dataKey="name" type="category" tick={{ fontSize: 11 }} width={90} />
                            <Tooltip />
                            <Bar dataKey="count" fill="var(--chart-6)" radius={[0, 4, 4, 0]} name={t("reports.students")} />
                        </BarChart>
                    </ResponsiveContainer>
                </div>
            )}

            <DataTable
                data={monthlyData}
                columns={enrollColumns}
                title={t("reports.monthlyBreakdown")}
                exportFilename={`enrollment_${year}`}
                pageSize={12}
            />
        </PageBody>
        </>
    );
}
