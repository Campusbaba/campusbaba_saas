"use client";

import { useMemo } from "react";
import { useFinanceAnalytics } from "@/hooks/useAnalytics";
import { usePayments } from "@/hooks/usePayments";
import { useExpenses } from "@/hooks/useExpenses";

export const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthKey = (year: number, monthIndex: number) => `${year}-${String(monthIndex + 1).padStart(2, "0")}`;

export interface YearMonthRow {
  month: string;
  key: string;
  income: number;
  expense: number;
  profit: number;
  future: boolean;
}

/**
 * Income and spending for each month of a calendar year, using the same definitions as
 * /analytics/finance: income = fee receipts (counter + online) + legacy payments marked paid;
 * expenses = every expense that was not rejected (salary is recorded as an expense).
 *
 * The analytics endpoint covers the last 24 months. Months outside that window fall back to what
 * the client can see (legacy payments and the expenses list), and `covered` says whether that
 * happened for any month of the year that has started.
 */
export function useYearFinance(year: number) {
  const { data: fin, isLoading: finLoading } = useFinanceAnalytics(24);
  const { payments, loading: paymentsLoading } = usePayments();
  const { expenses, loading: expensesLoading } = useExpenses();

  const result = useMemo(() => {
    const now = new Date();
    const series = new Map((fin?.series ?? []).map((s) => [s.month, s]));
    const paid = (payments ?? []).filter((p) => p.paymentStatus === "paid");
    const spent = (expenses ?? []).filter((e) => e.status !== "rejected");
    const inMonth = (raw: string | undefined, i: number) => {
      if (!raw) return false;
      const d = new Date(raw);
      return d.getFullYear() === year && d.getMonth() === i;
    };

    let covered = true;
    const rows: YearMonthRow[] = MONTH_LABELS.map((month, i) => {
      const key = monthKey(year, i);
      const future = year > now.getFullYear() || (year === now.getFullYear() && i > now.getMonth());
      const point = series.get(key);
      if (!point && !future) covered = false;
      const income = point ? point.collected : paid.filter((p) => inMonth(p.paidDate ?? p.createdAt, i)).reduce((s, p) => s + (p.amount ?? 0), 0);
      const expense = point ? point.expenses : spent.filter((e) => inMonth(e.date ?? e.createdAt, i)).reduce((s, e) => s + (e.amount ?? 0), 0);
      return { month, key, income, expense, profit: income - expense, future };
    });
    return { rows, covered: covered && !!fin };
  }, [fin, payments, expenses, year]);

  return { ...result, fin, loading: finLoading || paymentsLoading || expensesLoading };
}
