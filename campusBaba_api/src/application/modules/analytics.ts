import { db } from "./store";
import { agingBucket, round2 } from "../../domain/fees/FeeEngine";
import { smsCreditBalance, studentName } from "./notifications";

/**
 * Business analytics for the tenant dashboards. Everything is computed from the tenant's own rows
 * (RLS context), so it needs no extra storage and can never mix tenants.
 *
 * Money sources
 *  - Billed     = fee invoice net (gross − waivers), by invoice period (YYYY-MM) or creation month.
 *  - Collected  = non-void receipts by received date + legacy `payments` marked paid (by paid date).
 *  - Expenses   = expenses not rejected, by date. Payroll is posted as category `salary`, so it is
 *                 already inside expenses and reported separately as a share, never added twice.
 */
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY = 86_400_000;

const toDate = (v: unknown): Date | null => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
};
/** YYYY-MM-DD in Asia/Dhaka. */
const dhakaDay = (d: Date) => new Date(d.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
const monthOf = (d: Date) => dhakaDay(d).slice(0, 7);
const pct = (num: number, den: number) => (den > 0 ? round2((num / den) * 100) : 0);
const sum = <T>(rows: T[], f: (r: T) => number) => round2(rows.reduce((s, r) => s + (Number(f(r)) || 0), 0));
const change = (cur: number, prev: number) => (prev > 0 ? round2(((cur - prev) / prev) * 100) : cur > 0 ? 100 : 0);

export function lastMonths(n: number, now = new Date()): string[] {
  const [y, m] = monthOf(now).split("-").map(Number);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(d.toISOString().slice(0, 7));
  }
  return out;
}

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
function invoiceMonth(inv: any): string | null {
  if (MONTH_RE.test(String(inv.period || ""))) return String(inv.period);
  const d = toDate(inv.createdAt) || toDate(inv.dueDate);
  return d ? monthOf(d) : null;
}

interface Collection {
  amount: number;
  at: Date;
  method: string;
  studentId?: string;
}

function collections(): Collection[] {
  const out: Collection[] = [];
  for (const r of db.all<any>("receipts", (r) => !r.voidedAt)) {
    const at = toDate(r.receivedAt) || toDate(r.createdAt);
    if (at) out.push({ amount: Number(r.amount) || 0, at, method: String(r.method || "cash"), studentId: r.studentId });
  }
  for (const p of db.all<any>("payments", (p) => String(p.paymentStatus || "").toLowerCase() === "paid")) {
    const at = toDate(p.paidDate) || toDate(p.updatedAt) || toDate(p.createdAt);
    if (at) out.push({ amount: Number(p.amount) || 0, at, method: String(p.paymentMethod || "cash").toLowerCase(), studentId: p.studentId });
  }
  return out;
}

function liveInvoices() {
  return db.all<any>("fee_invoices", (i) => i.status !== "void");
}

function expensesRows() {
  return db
    .all<any>("expenses", (e) => String(e.status || "").toLowerCase() !== "rejected")
    .map((e) => ({ amount: Number(e.amount) || 0, at: toDate(e.date) || toDate(e.createdAt), category: String(e.category || "other"), sub: String(e.subcategory || "") }))
    .filter((e): e is { amount: number; at: Date; category: string; sub: string } => !!e.at);
}

function activeStudents() {
  return db.all<any>("students", (s) => !s.status || String(s.status).toLowerCase() === "active");
}

function classNameMap() {
  const m = new Map<string, string>();
  for (const c of db.all<any>("class_sections")) m.set(String(c.id), String(c.name || "Class"));
  return m;
}

export function financeAnalytics(opts: { months?: number; now?: Date } = {}) {
  const now = opts.now || new Date();
  const months = lastMonths(Math.min(24, Math.max(3, opts.months || 12)), now);
  const thisMonth = months[months.length - 1];
  const prevMonth = months[months.length - 2];

  const invoices = liveInvoices();
  const cols = collections();
  const exps = expensesRows();

  // ---- monthly series
  const series = months.map((month) => {
    const inv = invoices.filter((i) => invoiceMonth(i) === month);
    const billed = sum(inv, (i) => i.net);
    const realised = sum(inv, (i) => i.paid);
    const collected = sum(cols.filter((c) => monthOf(c.at) === month), (c) => c.amount);
    const monthExp = exps.filter((e) => monthOf(e.at) === month);
    const expenses = sum(monthExp, (e) => e.amount);
    const payroll = sum(monthExp.filter((e) => e.category === "salary"), (e) => e.amount);
    const waivers = sum(inv, (i) => i.waived);
    return {
      month,
      billed,
      collected,
      expenses,
      payroll,
      waivers,
      net: round2(collected - expenses),
      /** share of this period's invoices that has been paid so far */
      collectionRate: pct(realised, billed),
      margin: pct(collected - expenses, collected),
    };
  });
  let running = 0;
  for (const s of series) {
    running = round2(running + s.net);
    (s as any).cumulativeNet = running;
  }
  const cur = series[series.length - 1];
  const prev = series[series.length - 2] || { billed: 0, collected: 0, expenses: 0, net: 0, collectionRate: 0 };

  // ---- receivables and aging
  const open = invoices.filter((i) => Number(i.balance) > 0);
  const buckets: Record<string, { amount: number; count: number }> = {
    current: { amount: 0, count: 0 },
    "1-30": { amount: 0, count: 0 },
    "31-60": { amount: 0, count: 0 },
    "61-90": { amount: 0, count: 0 },
    "90+": { amount: 0, count: 0 },
  };
  for (const i of open) {
    const due = toDate(i.dueDate);
    const b = due ? agingBucket(due, now) : "current";
    buckets[b].amount = round2(buckets[b].amount + Number(i.balance));
    buckets[b].count++;
  }
  const outstanding = sum(open, (i) => i.balance);
  const overdue = round2(outstanding - buckets.current.amount);

  // ---- 12-month totals and ratios
  const last12 = series.slice(-12);
  const billed12 = sum(last12, (s) => s.billed);
  const collected12 = sum(last12, (s) => s.collected);
  const expenses12 = sum(last12, (s) => s.expenses);
  const payroll12 = sum(last12, (s) => s.payroll);
  const realised12 = sum(invoices.filter((i) => last12.some((s) => s.month === invoiceMonth(i))), (i) => i.paid);
  const billed90 = sum(invoices.filter((i) => {
    const d = toDate(i.createdAt);
    return d && now.getTime() - d.getTime() <= 90 * DAY;
  }), (i) => i.net);
  const students = activeStudents();

  // ---- forecast for next month (simple, explainable)
  const trailing = series.slice(-4, -1).filter((s) => s.billed > 0);
  const trailingRate = trailing.length ? sum(trailing, (s) => s.collectionRate) / trailing.length / 100 : 0.8;
  const recurringBilling = sum(
    invoices.filter((i) => invoiceMonth(i) === thisMonth && i.structureId),
    (i) => i.net
  ) || (trailing.length ? sum(trailing, (s) => s.billed) / trailing.length : 0);
  const avgExpenses = series.slice(-3).length ? sum(series.slice(-3), (s) => s.expenses) / series.slice(-3).length : 0;
  // arrears older than 30 days are recovered at a lower rate than current billing
  const arrearsRecovery = round2(buckets["1-30"].amount * 0.5 + buckets["31-60"].amount * 0.3 + buckets["61-90"].amount * 0.15 + buckets["90+"].amount * 0.05);
  const expectedCollection = round2(recurringBilling * Math.min(1, trailingRate) + arrearsRecovery);

  // ---- mixes
  const methodMap = new Map<string, number>();
  for (const c of cols.filter((c) => now.getTime() - c.at.getTime() <= 365 * DAY)) methodMap.set(c.method, round2((methodMap.get(c.method) || 0) + c.amount));
  const methodMix = [...methodMap.entries()].map(([method, amount]) => ({ method, amount, share: pct(amount, collected12) })).sort((a, b) => b.amount - a.amount);

  const catMap = new Map<string, number>();
  for (const e of exps.filter((e) => now.getTime() - e.at.getTime() <= 365 * DAY)) {
    const k = e.category === "other" && e.sub ? e.sub : e.category;
    catMap.set(k, round2((catMap.get(k) || 0) + e.amount));
  }
  const expenseByCategory = [...catMap.entries()].map(([category, amount]) => ({ category, amount, share: pct(amount, expenses12) })).sort((a, b) => b.amount - a.amount).slice(0, 8);

  // ---- per class
  const studentById = new Map(db.all<any>("students").map((s) => [String(s.id), s]));
  const classes = classNameMap();
  const classAgg = new Map<string, { className: string; billed: number; collected: number; outstanding: number; students: Set<string> }>();
  for (const i of invoices.filter((i) => last12.some((s) => s.month === invoiceMonth(i)) || Number(i.balance) > 0)) {
    const st = studentById.get(String(i.studentId));
    const key = String(st?.classRoomId || "unassigned");
    const row = classAgg.get(key) || { className: classes.get(key) || "Unassigned", billed: 0, collected: 0, outstanding: 0, students: new Set<string>() };
    row.billed = round2(row.billed + Number(i.net || 0));
    row.collected = round2(row.collected + Number(i.paid || 0));
    row.outstanding = round2(row.outstanding + Number(i.balance || 0));
    row.students.add(String(i.studentId));
    classAgg.set(key, row);
  }
  const byClass = [...classAgg.values()]
    .map((r) => ({ className: r.className, billed: r.billed, collected: r.collected, outstanding: r.outstanding, students: r.students.size, collectionRate: pct(r.collected, r.billed) }))
    .sort((a, b) => b.outstanding - a.outstanding)
    .slice(0, 12);

  // ---- defaulters
  const owed = new Map<string, { balance: number; invoices: number; oldestDue: Date | null }>();
  for (const i of open) {
    const k = String(i.studentId);
    const row = owed.get(k) || { balance: 0, invoices: 0, oldestDue: null };
    row.balance = round2(row.balance + Number(i.balance));
    row.invoices++;
    const due = toDate(i.dueDate);
    if (due && (!row.oldestDue || due < row.oldestDue)) row.oldestDue = due;
    owed.set(k, row);
  }
  const topDefaulters = [...owed.entries()]
    .map(([studentId, r]) => {
      const st = studentById.get(studentId);
      return {
        studentId,
        name: st ? studentName(st) : "Unknown student",
        studentCode: st?.studentId || "",
        className: classes.get(String(st?.classRoomId || "")) || "",
        balance: r.balance,
        invoices: r.invoices,
        daysOverdue: r.oldestDue ? Math.max(0, Math.floor((now.getTime() - r.oldestDue.getTime()) / DAY)) : 0,
      };
    })
    .sort((a, b) => b.balance - a.balance)
    .slice(0, 10);

  // ---- daily collections, last 30 days
  const daily: { date: string; amount: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const date = dhakaDay(new Date(now.getTime() - i * DAY));
    daily.push({ date, amount: 0 });
  }
  const dayIdx = new Map(daily.map((d, i) => [d.date, i]));
  for (const c of cols) {
    const i = dayIdx.get(dhakaDay(c.at));
    if (i !== undefined) daily[i].amount = round2(daily[i].amount + c.amount);
  }

  const dueNext7 = sum(open.filter((i) => {
    const d = toDate(i.dueDate);
    return d && d.getTime() >= now.getTime() - DAY && d.getTime() <= now.getTime() + 7 * DAY;
  }), (i) => i.balance);

  return {
    asOf: now.toISOString(),
    currency: "BDT",
    kpis: {
      billedThisMonth: cur.billed,
      collectedThisMonth: cur.collected,
      expensesThisMonth: cur.expenses,
      netThisMonth: cur.net,
      collectionRateThisMonth: cur.collectionRate,
      billedChange: change(cur.billed, prev.billed),
      collectedChange: change(cur.collected, prev.collected),
      expensesChange: change(cur.expenses, prev.expenses),
      netChange: change(cur.net, (prev as any).net),
      outstanding,
      overdue,
      overdueShare: pct(overdue, outstanding),
      dueNext7Days: dueNext7,
      billed12m: billed12,
      collected12m: collected12,
      expenses12m: expenses12,
      net12m: round2(collected12 - expenses12),
      operatingMargin12m: pct(collected12 - expenses12, collected12),
      collectionRate12m: pct(realised12, billed12),
      waivers12m: sum(last12, (s) => s.waivers),
      waiverShare12m: pct(sum(last12, (s) => s.waivers), billed12 + sum(last12, (s) => s.waivers)),
      payroll12m: payroll12,
      payrollShare12m: pct(payroll12, expenses12),
      /** days of billing currently sitting unpaid */
      dso: billed90 > 0 ? Math.round(outstanding / (billed90 / 90)) : 0,
      activeStudents: students.length,
      revenuePerStudentMonthly: students.length ? round2(collected12 / Math.max(1, last12.length) / students.length) : 0,
      defaulterCount: owed.size,
      defaulterShare: pct(owed.size, students.length),
    },
    forecast: {
      month: lastMonths(1, new Date(now.getTime() + 32 * DAY))[0],
      expectedBilling: round2(recurringBilling),
      expectedCollection,
      expectedExpenses: round2(avgExpenses),
      expectedNet: round2(expectedCollection - avgExpenses),
      basis: {
        collectionRate: round2(Math.min(1, trailingRate) * 100),
        arrearsRecovery,
      },
    },
    series,
    aging: Object.entries(buckets).map(([bucket, v]) => ({ bucket, ...v })),
    methodMix,
    expenseByCategory,
    byClass,
    topDefaulters,
    dailyCollections: daily,
    months: { current: thisMonth, previous: prevMonth },
  };
}

const PRESENT = new Set(["present", "late", "half_day"]);

export function overviewAnalytics(tenantId: string, now = new Date()) {
  const today = dhakaDay(now);
  const thisMonth = monthOf(now);
  const prevMonth = lastMonths(2, now)[0];
  const students = db.all<any>("students");
  const active = students.filter((s) => !s.status || String(s.status).toLowerCase() === "active");
  const joinedMonth = (s: any) => {
    const d = toDate(s.admissionDate) || toDate(s.createdAt);
    return d ? monthOf(d) : "";
  };
  const newThis = students.filter((s) => joinedMonth(s) === thisMonth).length;
  const newPrev = students.filter((s) => joinedMonth(s) === prevMonth).length;

  // attendance, last 30 days
  const byDay = new Map<string, { present: number; total: number }>();
  const from = now.getTime() - 30 * DAY;
  for (const a of db.all<any>("attendance_records")) {
    const d = toDate(a.date);
    if (!d || d.getTime() < from - DAY) continue;
    const k = dhakaDay(d);
    const row = byDay.get(k) || { present: 0, total: 0 };
    row.total++;
    if (PRESENT.has(String(a.status || "").toLowerCase())) row.present++;
    byDay.set(k, row);
  }
  const attendanceTrend = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, r]) => ({ date, rate: pct(r.present, r.total), present: r.present, total: r.total }));
  const todayAtt = byDay.get(today);
  const avgAttendance = attendanceTrend.length ? round2(attendanceTrend.reduce((s, r) => s + r.rate, 0) / attendanceTrend.length) : 0;

  // admissions funnel
  const leads = db.all<any>("leads");
  // Must match LEAD_STAGES in routes/admissionsRoutes.ts (kept literal: application code may not import routes).
  const STAGES = ["new", "contacted", "visited", "test_scheduled", "admitted", "lost"];
  const funnel = STAGES.map((stage) => ({ stage, count: leads.filter((l) => l.stage === stage).length }));
  const recent = leads.filter((l) => {
    const d = toDate(l.createdAt);
    return d && now.getTime() - d.getTime() <= 90 * DAY;
  });
  const conversion90 = pct(recent.filter((l) => l.stage === "admitted").length, recent.length);
  const followUpsDue = leads.filter((l) => {
    if (["admitted", "lost"].includes(l.stage)) return false;
    const due = toDate(l.followUpAt);
    return !!due && due.toISOString().slice(0, 10) <= today;
  }).length;

  // staff
  const staff = db.all<any>("staff", (s) => !s.status || String(s.status).toLowerCase() === "active");
  const teachers = staff.filter((s) => s.staffKind === "teacher" || !!s.teacherId).length;

  const fin = financeAnalytics({ months: 6, now });
  const alerts: { level: "critical" | "warning" | "info"; text: string; href: string }[] = [];
  const review = db.all<any>("online_payments", (p) => p.status === "needs_review").length;
  if (review) alerts.push({ level: "critical", text: `${review} online payment(s) need review`, href: "/admin/fees?tab=online" });
  const over90 = fin.aging.find((a) => a.bucket === "90+");
  if (over90 && over90.count) alerts.push({ level: "warning", text: `${over90.count} invoice(s) overdue by more than 90 days`, href: "/admin/fees?tab=dues" });
  const pendingLeave = db.all<any>("leave_requests", (l) => l.status === "pending").length;
  if (pendingLeave) alerts.push({ level: "info", text: `${pendingLeave} leave request(s) waiting for approval`, href: "/admin/hr" });
  if (followUpsDue) alerts.push({ level: "info", text: `${followUpsDue} admission follow-up(s) due`, href: "/admin/admissions" });
  let smsCredits: number | null = null;
  try {
    smsCredits = smsCreditBalance(tenantId);
    if (smsCredits < 100) alerts.push({ level: "warning", text: `Low SMS balance: ${smsCredits} credits`, href: "/admin/comms" });
  } catch {
    smsCredits = null;
  }

  return {
    asOf: now.toISOString(),
    people: {
      activeStudents: active.length,
      totalStudents: students.length,
      newStudentsThisMonth: newThis,
      newStudentsChange: change(newThis, newPrev),
      staff: staff.length,
      teachers,
      studentTeacherRatio: teachers ? round2(active.length / teachers) : 0,
    },
    attendance: {
      todayRate: todayAtt ? pct(todayAtt.present, todayAtt.total) : null,
      todayPresent: todayAtt?.present || 0,
      todayTotal: todayAtt?.total || 0,
      avg30: avgAttendance,
      trend: attendanceTrend,
    },
    admissions: { funnel, openLeads: leads.filter((l) => !["admitted", "lost"].includes(l.stage)).length, conversion90, followUpsDue },
    finance: {
      collectedThisMonth: fin.kpis.collectedThisMonth,
      collectedChange: fin.kpis.collectedChange,
      billedThisMonth: fin.kpis.billedThisMonth,
      outstanding: fin.kpis.outstanding,
      overdue: fin.kpis.overdue,
      collectionRateThisMonth: fin.kpis.collectionRateThisMonth,
      netThisMonth: fin.kpis.netThisMonth,
      dueNext7Days: fin.kpis.dueNext7Days,
      series: fin.series,
      dailyCollections: fin.dailyCollections,
      aging: fin.aging,
    },
    smsCredits,
    alerts,
  };
}
