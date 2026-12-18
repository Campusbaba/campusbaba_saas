import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard, Users, GraduationCap, Briefcase, UserCheck, BookOpen, Building2, DoorOpen, CalendarCheck,
  Clock, FilePen, CreditCard, Wallet, Bell, BarChart3, TrendingDown, TrendingUp, ClipboardCheck, ShieldCheck,
  Layers, Library, MessageSquare, Smartphone, School, Receipt, UserPlus, BadgeCheck, Upload, CalendarRange, Bus,
  Rocket, IdCard, LineChart, PieChart, FileText, ClipboardList, CheckSquare, Radio,
} from "lucide-react";

export type PortalRole = "admin" | "teacher" | "parent" | "student";

export interface NavLink {
  label: string;
  /** i18n key; the label is the fallback */
  i18n?: string;
  href: string;
  icon: LucideIcon;
  /** any of these permissions shows the link (server still enforces) */
  perms?: string[];
  /** tenant feature flag that must be on */
  flag?: "coachingBatches" | "library" | "sms" | "onlinePayments" | "transport" | "hostel";
  keywords?: string;
}

export interface NavSection {
  label: string;
  i18n?: string;
  items: NavLink[];
}

const ADMIN: NavSection[] = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", i18n: "common.pages.dashboard", href: "/admin/dashboard", icon: LayoutDashboard, perms: ["dashboard:admin:read"], keywords: "home kpi" },
      { label: "Finance analytics", href: "/admin/reports/finance", icon: LineChart, perms: ["reports:financial:read"], keywords: "revenue profit cash forecast dues" },
      { label: "Setup & support", href: "/admin/setup", icon: Rocket, perms: ["settings:manage", "support:tickets", "branches:manage"], keywords: "checklist onboarding branches ticket" },
    ],
  },
  {
    label: "Front office",
    items: [
      { label: "Admissions", href: "/admin/admissions", icon: UserPlus, perms: ["admissions:read"], keywords: "leads enquiry crm funnel" },
      { label: "Fees & collection", href: "/admin/fees", icon: Receipt, perms: ["payments:read", "fees:collect"], keywords: "invoice receipt dues waiver fine collect" },
      { label: "MFS verification", i18n: "sidebar.items.mfsVerification", href: "/admin/mfs-payments", icon: Smartphone, perms: ["payments:verify_trx"], flag: "onlinePayments", keywords: "bkash nagad trx" },
      { label: "Payments ledger", i18n: "common.pages.payments", href: "/admin/payments", icon: CreditCard, perms: ["payments:read"], keywords: "legacy payment" },
      { label: "Certificates", href: "/admin/documents", icon: IdCard, perms: ["documents:issue"], keywords: "testimonial tc id card admit" },
      { label: "Import students", href: "/admin/import", icon: Upload, perms: ["data:import"], keywords: "csv excel bulk" },
    ],
  },
  {
    label: "People",
    items: [
      { label: "Students", i18n: "common.pages.students", href: "/admin/students", icon: GraduationCap, perms: ["students:read"] },
      { label: "Parents", i18n: "common.pages.parents", href: "/admin/parents", icon: Users, perms: ["parents:read"], keywords: "guardian" },
      { label: "Teachers", i18n: "common.pages.teachers", href: "/admin/teachers", icon: UserCheck, perms: ["teachers:read"] },
      { label: "Employees", i18n: "common.pages.employees", href: "/admin/employees", icon: Briefcase, perms: ["employees:read"], keywords: "staff" },
    ],
  },
  {
    label: "Academics",
    items: [
      { label: "Sessions & promotion", href: "/admin/academics", icon: School, perms: ["academics:read"], keywords: "year subject class level shift promote" },
      { label: "Classrooms", i18n: "sidebar.items.classRooms", href: "/admin/classrooms", icon: DoorOpen, perms: ["academics:read"], keywords: "section" },
      { label: "Departments", i18n: "common.pages.departments", href: "/admin/departments", icon: Building2, perms: ["academics:read"] },
      { label: "Courses", i18n: "common.pages.courses", href: "/admin/courses", icon: BookOpen, perms: ["academics:read"] },
      { label: "Routines", i18n: "common.pages.routines", href: "/admin/routines", icon: Clock, perms: ["academics:read"], keywords: "timetable" },
      { label: "Attendance", i18n: "common.pages.attendance", href: "/admin/attendance", icon: CalendarCheck, perms: ["attendance:read"] },
      { label: "Exams", i18n: "common.pages.exams", href: "/admin/exams", icon: FilePen, perms: ["exams:read"] },
      { label: "Exam marks", i18n: "common.pages.exammarks", href: "/admin/exams/marks", icon: ClipboardCheck, perms: ["marks:read"], keywords: "result grade" },
    ],
  },
  {
    label: "Coaching",
    items: [
      { label: "Batches", i18n: "sidebar.items.coachingBatches", href: "/admin/batches", icon: Layers, perms: ["batches:read"], flag: "coachingBatches" },
      { label: "Schedule & teacher pay", href: "/admin/coaching", icon: CalendarRange, perms: ["batches:read"], flag: "coachingBatches", keywords: "timetable remuneration payable waitlist" },
    ],
  },
  {
    label: "Operations",
    items: [
      { label: "HR & payroll", href: "/admin/hr", icon: BadgeCheck, perms: ["payroll:read", "hr:leave:approve", "attendance:staff:manage"], keywords: "leave salary payslip" },
      { label: "Expenses", i18n: "common.pages.expenses", href: "/admin/expenses", icon: Wallet, perms: ["expenses:read"] },
      { label: "Transport, hostel & library", href: "/admin/operations", icon: Bus, perms: ["transport:read", "hostel:read", "library:read"], keywords: "vehicle route room bed book loan" },
      { label: "Study library", i18n: "sidebar.items.studyLibrary", href: "/admin/library", icon: Library, perms: ["library:read"], flag: "library" },
    ],
  },
  {
    label: "Communication",
    items: [
      { label: "Notices", i18n: "common.pages.notices", href: "/admin/notices", icon: Bell, perms: ["notices:read"] },
      { label: "SMS centre", href: "/admin/comms", icon: MessageSquare, perms: ["sms:send"], flag: "sms", keywords: "bulk template credits" },
      { label: "SMS gateway", i18n: "sidebar.items.smsGateway", href: "/admin/sms", icon: Radio, perms: ["sms:send"], flag: "sms" },
    ],
  },
  {
    label: "Reports",
    items: [
      { label: "Profit & expense", i18n: "sidebar.items.profitExpense", href: "/admin/reports/profit-expense", icon: TrendingDown, perms: ["reports:financial:read"] },
      { label: "Income", i18n: "common.pages.income", href: "/admin/reports/income", icon: BarChart3, perms: ["reports:financial:read"] },
      { label: "Enrollment", i18n: "common.pages.enrollment", href: "/admin/reports/enrollment", icon: PieChart, perms: ["reports:financial:read"] },
      { label: "Projection", i18n: "common.pages.projection", href: "/admin/reports/projection", icon: TrendingUp, perms: ["reports:financial:read"] },
    ],
  },
  {
    label: "Administration",
    items: [
      { label: "Billing & subscription", href: "/admin/billing", icon: CreditCard, perms: ["billing:subscription:manage"], keywords: "plan invoice renew" },
      { label: "Access control", i18n: "common.pages.accessControl", href: "/admin/settings", icon: ShieldCheck, perms: ["users:manage", "settings:manage"], keywords: "roles permissions settings" },
    ],
  },
];

const TEACHER: NavSection[] = [
  { label: "Overview", items: [{ label: "Dashboard", i18n: "common.pages.dashboard", href: "/teacher/dashboard", icon: LayoutDashboard }] },
  {
    label: "Teaching",
    items: [
      { label: "My routines", i18n: "sidebar.items.myRoutines", href: "/teacher/routines", icon: Clock },
      { label: "Attendance", i18n: "common.pages.attendance", href: "/teacher/attendance", icon: CalendarCheck },
      { label: "Lecture sheets", i18n: "sidebar.items.lectureSheets", href: "/teacher/materials", icon: FileText },
      { label: "Assignments", i18n: "sidebar.items.assignments", href: "/teacher/assignments", icon: ClipboardList },
    ],
  },
  {
    label: "Exams",
    items: [
      { label: "Exams", i18n: "common.pages.exams", href: "/teacher/exams", icon: FilePen },
      { label: "Exam marks", i18n: "common.pages.exammarks", href: "/teacher/exams/marks", icon: ClipboardCheck },
      { label: "MCQ tests", i18n: "sidebar.items.mcqTests", href: "/teacher/mcq", icon: CheckSquare },
    ],
  },
  {
    label: "Me",
    items: [
      { label: "Notices", i18n: "common.pages.notices", href: "/teacher/notices", icon: Bell },
      { label: "My leave & payslips", href: "/teacher/hr", icon: Briefcase },
    ],
  },
];

const PARENT: NavSection[] = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", i18n: "common.pages.dashboard", href: "/parent/dashboard", icon: LayoutDashboard },
      { label: "My children", i18n: "sidebar.items.myChildren", href: "/parent/children", icon: Users },
      { label: "Fees & payments", i18n: "common.pages.payments", href: "/parent/payments", icon: CreditCard, keywords: "invoice pay bkash" },
    ],
  },
  {
    label: "Learning",
    items: [
      { label: "Routines", i18n: "sidebar.items.myRoutines", href: "/parent/routines", icon: Clock },
      { label: "Attendance", i18n: "common.pages.attendance", href: "/parent/attendance", icon: CalendarCheck },
      { label: "Study library", i18n: "sidebar.items.studyLibrary", href: "/parent/library", icon: Library },
      { label: "Exams", i18n: "common.pages.exams", href: "/parent/exams", icon: FilePen },
      { label: "Results", i18n: "common.pages.exammarks", href: "/parent/exams/marks", icon: ClipboardCheck },
    ],
  },
];

const STUDENT: NavSection[] = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", i18n: "common.pages.dashboard", href: "/student/dashboard", icon: LayoutDashboard },
      { label: "Fees & payments", i18n: "common.pages.payments", href: "/student/payments", icon: CreditCard },
      { label: "Pay by MFS", i18n: "sidebar.items.mfsPay", href: "/student/mfs-pay", icon: Smartphone },
    ],
  },
  {
    label: "Learning",
    items: [
      { label: "Routines", i18n: "sidebar.items.myRoutines", href: "/student/routines", icon: Clock },
      { label: "Attendance", i18n: "common.pages.attendance", href: "/student/attendance", icon: CalendarCheck },
      { label: "Study library", i18n: "sidebar.items.studyLibrary", href: "/student/library", icon: Library },
      { label: "Assignments", i18n: "sidebar.items.assignments", href: "/student/assignments", icon: ClipboardList },
    ],
  },
  {
    label: "Exams",
    items: [
      { label: "Exam schedule", i18n: "sidebar.items.examSchedule", href: "/student/exams", icon: FilePen },
      { label: "Results", i18n: "common.pages.exammarks", href: "/student/exams/marks", icon: ClipboardCheck },
      { label: "MCQ tests", i18n: "sidebar.items.mcqTests", href: "/student/mcq", icon: CheckSquare },
    ],
  },
];

export const NAVIGATION: Record<PortalRole, NavSection[]> = { admin: ADMIN, teacher: TEACHER, parent: PARENT, student: STUDENT };

/** Filter by permissions and feature flags. With no config loaded yet, everything is shown (the API enforces access). */
export function visibleNavigation(
  role: PortalRole,
  opts: { permissions?: string[] | null; flags?: Record<string, boolean> | null; isOwner?: boolean }
): NavSection[] {
  const perms = opts.permissions ? new Set(opts.permissions) : null;
  return NAVIGATION[role]
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (item.flag && opts.flags && opts.flags[item.flag] === false) return false;
        if (!item.perms || !perms || opts.isOwner) return true;
        return item.perms.some((p) => perms.has(p));
      }),
    }))
    .filter((s) => s.items.length > 0);
}

export function portalOf(pathname: string): PortalRole {
  if (pathname.startsWith("/teacher")) return "teacher";
  if (pathname.startsWith("/parent")) return "parent";
  if (pathname.startsWith("/student")) return "student";
  return "admin";
}

/** Find the section and link that match a path (longest href wins). */
export function locate(pathname: string): { section?: NavSection; link?: NavLink } {
  let best: { section?: NavSection; link?: NavLink; len: number } = { len: 0 };
  for (const section of NAVIGATION[portalOf(pathname)]) {
    for (const link of section.items) {
      if ((pathname === link.href || pathname.startsWith(link.href + "/")) && link.href.length > best.len) {
        best = { section, link, len: link.href.length };
      }
    }
  }
  return { section: best.section, link: best.link };
}
