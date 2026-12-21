"use client";

import Link from "next/link";
import { ArrowRight, BarChart3, DollarSign, LineChart, TrendingDown, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Header } from "@/components/layout/Header";
import { PageBody, PageHeader } from "@/components/kit";

export default function ReportsPage() {
  const { t } = useTranslation();

  const reportCards = [
    { title: t("reports.profitExpenseReport"), description: t("reports.profitExpenseDesc"), icon: TrendingDown, tone: "bg-danger-bg text-danger", href: "/admin/reports/profit-expense" },
    { title: t("reports.incomeReport"), description: t("reports.incomeDesc"), icon: DollarSign, tone: "bg-success-bg text-success", href: "/admin/reports/income" },
    { title: t("reports.enrollmentReport"), description: t("reports.enrollmentDesc"), icon: Users, tone: "bg-info-bg text-info", href: "/admin/reports/enrollment" },
    { title: t("reports.businessProjection"), description: t("reports.businessProjectionDesc"), icon: BarChart3, tone: "bg-primary-soft text-primary", href: "/admin/reports/projection" },
  ];

  return (
    <>
      <Header title={t("reports.allReports")} />
      <PageBody>
        <PageHeader eyebrow="Insights" title={t("reports.allReports")} description={t("reports.viewAnalytics")} />

        <Link
          href="/admin/reports/finance"
          className="group flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)] transition-all hover:border-primary/40 hover:shadow-[var(--shadow-raised)] sm:flex-row sm:items-center"
        >
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
            <LineChart className="size-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold">Finance analytics</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Collections, expenses, margin, receivables aging, days sales outstanding, collection efficiency, dues by class and next month&apos;s forecast, all in one place.
            </p>
          </div>
          <span className="flex items-center gap-1 text-sm font-medium text-primary">
            Open <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {reportCards.map((card) => (
            <Link
              key={card.href}
              href={card.href}
              className="group rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)] transition-all hover:border-primary/40 hover:shadow-[var(--shadow-raised)]"
            >
              <span className={`mb-4 inline-grid size-11 place-items-center rounded-xl ${card.tone}`}>
                <card.icon className="size-5" />
              </span>
              <h3 className="mb-1 text-sm font-semibold">{card.title}</h3>
              <p className="text-xs leading-relaxed text-muted-foreground">{card.description}</p>
              <span className="mt-4 flex items-center gap-1 text-xs font-medium text-primary">
                {t("reports.viewReport")} <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      </PageBody>
    </>
  );
}
