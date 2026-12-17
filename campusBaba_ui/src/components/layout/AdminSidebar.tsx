 "use client";
import { AppSidebar, NavItemOrGroup } from "./Sidebar";
import {
    LayoutDashboard, Users, GraduationCap, Briefcase, UserCheck,
    BookOpen, Building2, DoorOpen, CalendarCheck, Clock, FilePen,
    CreditCard, Wallet, Bell, BarChart3, TrendingDown, DollarSign, TrendingUp, ClipboardCheck,
    ShieldCheck, Layers, Library, MessageSquare, Smartphone,
    School, Receipt, UserPlus, BadgeCheck, Upload, CalendarRange, Bus, Rocket, IdCard,
} from "lucide-react";
import { useGovernance } from "@/hooks/useGovernance";
import { useAuth } from "@/hooks/useAuth";

export function AdminSidebar() {
    const { role } = useAuth();
    const { config } = useGovernance();
    const onlinePaymentsEnabled = config?.featureFlags?.onlinePayments ?? true;
    const batchesEnabled = config?.featureFlags?.coachingBatches ?? true;
    const libraryEnabled = config?.featureFlags?.library ?? true;
    const smsEnabled = config?.featureFlags?.sms ?? true;

    const navItems: NavItemOrGroup[] = [
        { labelKey: "common.pages.dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
        { labelKey: "Setup & support", href: "/admin/setup", icon: Rocket },
        {
            labelKey: "Front office",
            icon: UserPlus,
            items: [
                { labelKey: "Admissions", href: "/admin/admissions", icon: UserPlus },
                { labelKey: "Fees & collection", href: "/admin/fees", icon: Receipt },
                { labelKey: "Certificates", href: "/admin/documents", icon: IdCard },
                { labelKey: "Import students", href: "/admin/import", icon: Upload },
            ],
        },
        {
            labelKey: "sidebar.groups.users",
            icon: Users,
            items: [
                { labelKey: "common.pages.students", href: "/admin/students", icon: GraduationCap },
                { labelKey: "common.pages.teachers", href: "/admin/teachers", icon: UserCheck },
                { labelKey: "common.pages.employees", href: "/admin/employees", icon: Briefcase },
                { labelKey: "common.pages.parents", href: "/admin/parents", icon: Users },
            ],
        },
        {
            labelKey: "sidebar.groups.academics",
            icon: BookOpen,
            items: [
                { labelKey: "Sessions, subjects & promotion", href: "/admin/academics", icon: School },
                { labelKey: "common.pages.departments", href: "/admin/departments", icon: Building2 },
                { labelKey: "common.pages.courses", href: "/admin/courses", icon: BookOpen },
                ...(batchesEnabled
                    ? [
                          { labelKey: "sidebar.items.coachingBatches", href: "/admin/batches", icon: Layers },
                          { labelKey: "Coaching schedule & pay", href: "/admin/coaching", icon: CalendarRange },
                      ]
                    : []),
                ...(libraryEnabled
                    ? [{ labelKey: "sidebar.items.studyLibrary", href: "/admin/library", icon: Library }]
                    : []),
                { labelKey: "sidebar.items.classRooms", href: "/admin/classrooms", icon: DoorOpen },
                { labelKey: "common.pages.attendance", href: "/admin/attendance", icon: CalendarCheck },
                { labelKey: "common.pages.routines", href: "/admin/routines", icon: Clock },
            ],
        },
        {
            labelKey: "sidebar.groups.examManagement",
            icon: FilePen,
            items: [
                { labelKey: "common.pages.exams", href: "/admin/exams", icon: FilePen },
                { labelKey: "common.pages.exammarks", href: "/admin/exams/marks", icon: ClipboardCheck },
            ],
        },
        ...(onlinePaymentsEnabled
            ? [
                  {
                      labelKey: "sidebar.groups.paymentManagement",
                      icon: CreditCard,
                      items: [
                          { labelKey: "common.pages.payments", href: "/admin/payments", icon: CreditCard },
                          { labelKey: "sidebar.items.mfsVerification", href: "/admin/mfs-payments", icon: Smartphone },
                      ],
                  },
              ]
            : []),
        { labelKey: "HR & payroll", href: "/admin/hr", icon: BadgeCheck },
        { labelKey: "Transport, hostel & library", href: "/admin/operations", icon: Bus },
        {
            labelKey: "sidebar.groups.expenseManagement",
            icon: Wallet,
            items: [
                { labelKey: "common.pages.expenses", href: "/admin/expenses", icon: Wallet },
            ],
        },
        {
            labelKey: "sidebar.groups.noticeManagement",
            icon: Bell,
            items: [
                { labelKey: "common.pages.notices", href: "/admin/notices", icon: Bell },
                ...(smsEnabled
                    ? [
                          { labelKey: "SMS centre", href: "/admin/comms", icon: MessageSquare },
                          { labelKey: "sidebar.items.smsGateway", href: "/admin/sms", icon: Smartphone },
                      ]
                    : []),
            ],
        },
        {
            labelKey: "sidebar.groups.reports",
            icon: BarChart3,
            items: [
                { labelKey: "sidebar.items.profitExpense", href: "/admin/reports/profit-expense", icon: TrendingDown },
                { labelKey: "common.pages.income", href: "/admin/reports/income", icon: DollarSign },
                { labelKey: "common.pages.enrollment", href: "/admin/reports/enrollment", icon: Users },
                { labelKey: "common.pages.projection", href: "/admin/reports/projection", icon: TrendingUp },
            ],
        },
        {
            labelKey: "Billing & Subscription",
            href: "/admin/billing",
            icon: CreditCard,
        },
        {
            labelKey: "common.pages.accessControl",
            href: "/admin/settings",
            icon: ShieldCheck,
        },
    ];

    return <AppSidebar role={role === "superadmin" ? "superadmin" : "admin"} navItems={navItems} />;
}
