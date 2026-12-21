"use client";
import { useQuery } from "@tanstack/react-query";
import api from "@/lib/axios";

export interface MonthPoint {
  month: string;
  billed: number;
  collected: number;
  expenses: number;
  payroll: number;
  waivers: number;
  net: number;
  collectionRate: number;
  margin: number;
  cumulativeNet: number;
}
export interface AgingRow { bucket: string; amount: number; count: number }
export interface Defaulter { studentId: string; name: string; studentCode: string; className: string; balance: number; invoices: number; daysOverdue: number }

export interface FinanceAnalytics {
  asOf: string;
  kpis: {
    billedThisMonth: number; collectedThisMonth: number; expensesThisMonth: number; netThisMonth: number; collectionRateThisMonth: number;
    billedChange: number; collectedChange: number; expensesChange: number; netChange: number;
    outstanding: number; overdue: number; overdueShare: number; dueNext7Days: number;
    billed12m: number; collected12m: number; expenses12m: number; net12m: number; operatingMargin12m: number; collectionRate12m: number;
    waivers12m: number; waiverShare12m: number; payroll12m: number; payrollShare12m: number; dso: number;
    activeStudents: number; revenuePerStudentMonthly: number; defaulterCount: number; defaulterShare: number;
  };
  forecast: { month: string; expectedBilling: number; expectedCollection: number; expectedExpenses: number; expectedNet: number; basis: { collectionRate: number; arrearsRecovery: number } };
  series: MonthPoint[];
  aging: AgingRow[];
  methodMix: { method: string; amount: number; share: number }[];
  expenseByCategory: { category: string; amount: number; share: number }[];
  byClass: { className: string; billed: number; collected: number; outstanding: number; students: number; collectionRate: number }[];
  topDefaulters: Defaulter[];
  dailyCollections: { date: string; amount: number }[];
  months: { current: string; previous: string };
}

export interface OverviewAnalytics {
  asOf: string;
  people: { activeStudents: number; totalStudents: number; newStudentsThisMonth: number; newStudentsChange: number; staff: number; teachers: number; studentTeacherRatio: number };
  attendance: { todayRate: number | null; todayPresent: number; todayTotal: number; avg30: number; trend: { date: string; rate: number; present: number; total: number }[] };
  admissions: { funnel: { stage: string; count: number }[]; openLeads: number; conversion90: number; followUpsDue: number };
  finance: {
    collectedThisMonth: number; collectedChange: number; billedThisMonth: number; outstanding: number; overdue: number;
    collectionRateThisMonth: number; netThisMonth: number; dueNext7Days: number;
    series: MonthPoint[]; dailyCollections: { date: string; amount: number }[]; aging: AgingRow[];
  };
  smsCredits: number | null;
  alerts: { level: "critical" | "warning" | "info"; text: string; href: string }[];
}

export function useOverviewAnalytics(enabled = true) {
  return useQuery({
    queryKey: ["analytics", "overview"],
    queryFn: async () => (await api.get("/analytics/overview")).data.data as OverviewAnalytics,
    enabled,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });
}

export function useFinanceAnalytics(months = 12, enabled = true) {
  return useQuery({
    queryKey: ["analytics", "finance", months],
    queryFn: async () => (await api.get("/analytics/finance", { params: { months } })).data.data as FinanceAnalytics,
    enabled,
    staleTime: 60_000,
  });
}
