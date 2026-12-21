"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/layout/Header";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useGovernance } from "@/hooks/useGovernance";
import { OrgAdminsManager } from "@/components/layout/OrgAdminsManager";
import { bdApi } from "@/lib/bdApi";
import { toast } from "@/lib/toast";
import {
  ShieldCheck,
  KeyRound,
  Layers,
  Award,
  CreditCard,
  Save,
  CheckCircle2,
  Lock,
  Sparkles,
  Crown,
  Calculator,
  FileDown,
  RotateCcw,
} from "lucide-react";

const DEFAULT_GRADE_BANDS = [
  { minPercentage: 80, maxPercentage: 100, letterGrade: "A+", gradePoint: 5.0 },
  { minPercentage: 70, maxPercentage: 79, letterGrade: "A", gradePoint: 4.0 },
  { minPercentage: 60, maxPercentage: 69, letterGrade: "A-", gradePoint: 3.5 },
  { minPercentage: 50, maxPercentage: 59, letterGrade: "B", gradePoint: 3.0 },
  { minPercentage: 40, maxPercentage: 49, letterGrade: "C", gradePoint: 2.0 },
  { minPercentage: 33, maxPercentage: 39, letterGrade: "D", gradePoint: 1.0 },
  { minPercentage: 0, maxPercentage: 32, letterGrade: "F", gradePoint: 0.0 },
];

const ROLE_LIST = [
  { key: "employee", label: "Staff / Employee" },
  { key: "teacher", label: "Teacher" },
  { key: "student", label: "Student" },
  { key: "parent", label: "Parent / Guardian" },
  { key: "accountant", label: "Accountant" },
  { key: "librarian", label: "Librarian" },
];

const PERMISSION_CATALOG = [
  { code: "users:invite", label: "Issue Signed QR Invitations", group: "Academic & Users" },
  { code: "students:read", label: "View Students", group: "Academic & Users" },
  { code: "students:write", label: "Create / Edit Students", group: "Academic & Users" },
  { code: "teachers:read", label: "View Teachers", group: "Academic & Users" },
  { code: "teachers:write", label: "Create / Edit Teachers", group: "Academic & Users" },
  { code: "employees:read", label: "View Employees", group: "Academic & Users" },
  { code: "employees:write", label: "Create / Edit Employees", group: "Academic & Users" },
  { code: "parents:read", label: "View Guardians", group: "Academic & Users" },
  { code: "parents:write", label: "Create / Edit Guardians", group: "Academic & Users" },
  { code: "academics:read", label: "View Classes & Routines", group: "Academic & Users" },
  { code: "academics:write", label: "Manage Classes & Routines", group: "Academic & Users" },
  { code: "attendance:read", label: "View Attendance", group: "Academic & Users" },
  { code: "attendance:mark", label: "Mark Attendance", group: "Academic & Users" },
  { code: "batches:read", label: "View Coaching Batches", group: "Academic & Users" },
  { code: "batches:write", label: "Manage Coaching Batches", group: "Academic & Users" },
  { code: "exams:read", label: "View Exams & Results", group: "Exams & Grading" },
  { code: "exams:write", label: "Create Exams", group: "Exams & Grading" },
  { code: "marks:read", label: "View Subject Marks & Tabulation", group: "Exams & Grading" },
  { code: "marks:evaluate", label: "Enter / Evaluate Subject Marks", group: "Exams & Grading" },
  { code: "marks:publish", label: "Publish Term Results & GPA", group: "Exams & Grading" },
  { code: "payments:read", label: "View Fees & Invoices", group: "Finance & Billing" },
  { code: "payments:write", label: "Create / Record Fee Payments", group: "Finance & Billing" },
  { code: "payments:verify_trx", label: "Verify Manual bKash/Nagad TrxID", group: "Finance & Billing" },
  { code: "expenses:read", label: "View Expenses", group: "Finance & Billing" },
  { code: "expenses:write", label: "Create Expense Entries", group: "Finance & Billing" },
  { code: "expenses:approve", label: "Approve Expenses", group: "Finance & Billing" },
  { code: "reports:financial:read", label: "View Profit & Income Reports", group: "Finance & Billing" },
  { code: "notices:read", label: "Read Notices", group: "Operations & Add-ons" },
  { code: "notices:write", label: "Publish Notices", group: "Operations & Add-ons" },
  { code: "sms:send", label: "Send Bulk / Absentee BTRC SMS", group: "Operations & Add-ons" },
  { code: "library:read", label: "View Library Catalog", group: "Operations & Add-ons" },
  { code: "library:write", label: "Manage Library Books & Loans", group: "Operations & Add-ons" },
  { code: "transport:read", label: "View Transport Routes", group: "Operations & Add-ons" },
  { code: "transport:write", label: "Manage Transport Routes", group: "Operations & Add-ons" },
  { code: "hostel:read", label: "View Hostel Allocations", group: "Operations & Add-ons" },
  { code: "hostel:write", label: "Manage Hostel Rooms & Beds", group: "Operations & Add-ons" },
];

const FEATURE_META: Array<{
  key:
    | "coachingBatches"
    | "gpa5Grading"
    | "madrasaTrack"
    | "onlinePayments"
    | "sms"
    | "library"
    | "transport"
    | "hostel";
  title: string;
  desc: string;
}> = [
  {
    key: "coachingBatches",
    title: "Coaching Batches & MCQ Engine",
    desc: "Batch capacity waitlists, mid-month pro-rated fee calculation, MCQ negative marking, and teacher revenue-share.",
  },
  {
    key: "gpa5Grading",
    title: "Bangladesh 5.00 GPA & 4th Subject Bonus",
    desc: "NCTB 5.00 GPA scale, 4th-subject bonus above 2.00, mandatory fail rules, merit rank, and Bangla PDF marksheets.",
  },
  {
    key: "madrasaTrack",
    title: "Alia & Qawmi Madrasa Track",
    desc: "Dakhil/Alim/Dawra-e-Hadith classes, Hifz Para/Sabaq/Sabqi/Manzil progress logs, and Zakat/Lillah fund separation.",
  },
  {
    key: "onlinePayments",
    title: "bKash / Nagad / SSLCommerz & MFS TrxID Verification",
    desc: "Allow guardians to submit bKash/Nagad Send-Money TrxID or pay online with accountant approval.",
  },
  {
    key: "sms",
    title: "BTRC Masking SMS & Absentee Alerts",
    desc: "Bangla Unicode (UCS-2) & GSM-7 segment calculator, BTRC quiet hours (21:00–09:00), and automated guardian SMS.",
  },
  {
    key: "library",
    title: "Library Management",
    desc: "Book catalog, student/teacher circulation loans, and overdue fine ledger.",
  },
  {
    key: "transport",
    title: "Transport & Bus Routes",
    desc: "Bus route stops, monthly pickup fee synchronization, and student transport assignments.",
  },
  {
    key: "hostel",
    title: "Hostel & Mess Management",
    desc: "Dormitory room allocation, bed capacity, and monthly mess billing.",
  },
];

export default function AdminGovernanceSettingsPage() {
  const { config, loading, updateConfig, saveCredentials } = useGovernance();
  const [activeTab, setActiveTab] = useState<
    "admins" | "rbac" | "modules" | "grading" | "gateways"
  >("admins");
  const [selectedRole, setSelectedRole] = useState<string>("teacher");
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [roleMatrix, setRoleMatrix] = useState<Record<string, string[]>>({});
  const [featureFlags, setFeatureFlags] = useState({
    coachingBatches: true,
    gpa5Grading: true,
    madrasaTrack: false,
    onlinePayments: true,
    sms: true,
    library: true,
    transport: true,
    hostel: true,
  });
  const [securitySettings, setSecuritySettings] = useState({
    allowQrSelfRegistration: true,
    requireAccountantTrxVerification: true,
    autoActivateStudentOnPayment: true,
    ipAllowlist: [] as string[],
  });
  const [gradingScheme, setGradingScheme] = useState({
    name: "NCTB Standard 5.00 GPA",
    maxGpa: 5.0,
    enableFourthSubjectBonus: true,
    fourthSubjectDeduction: 2.0,
    failIfAnyMandatoryFailed: true,
  });
  const [gradeBands, setGradeBands] = useState(DEFAULT_GRADE_BANDS);

  // Interactive 5.00 GPA & 4th-Subject Live Simulator state
  const [simStudentName, setSimStudentName] = useState("রহিম উদ্দিন (Rahim Uddin)");
  const [simStudentCode, setSimStudentCode] = useState("STU-2026-01");
  const [simSubjects, setSimSubjects] = useState([
    { subjectCode: "BAN-101", subjectName: "Bangla", marksObtained: 84, totalMarks: 100, isFourthSubject: false },
    { subjectCode: "ENG-102", subjectName: "English", marksObtained: 76, totalMarks: 100, isFourthSubject: false },
    { subjectCode: "MTH-103", subjectName: "General Mathematics", marksObtained: 92, totalMarks: 100, isFourthSubject: false },
    { subjectCode: "PHY-104", subjectName: "Physics", marksObtained: 81, totalMarks: 100, isFourthSubject: false },
    { subjectCode: "CHM-105", subjectName: "Chemistry", marksObtained: 74, totalMarks: 100, isFourthSubject: false },
    { subjectCode: "HM-106", subjectName: "Higher Math (4th Subject)", marksObtained: 88, totalMarks: 100, isFourthSubject: true },
  ]);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const [credForm, setCredForm] = useState({
    capability: "payment" as "payment" | "sms",
    providerCode: "bkash",
    apiKey: "",
    apiSecret: "",
    merchantNumber: "",
  });

  useEffect(() => {
    if (config) {
      setRoleMatrix(config.rolePermissions || {});
      if (config.featureFlags) setFeatureFlags(config.featureFlags);
      if (config.securitySettings) setSecuritySettings(config.securitySettings);
      if (config.gradingScheme) {
        setGradingScheme({
          name: config.gradingScheme.name || "NCTB Standard 5.00 GPA",
          maxGpa: config.gradingScheme.maxGpa ?? 5.0,
          enableFourthSubjectBonus:
            config.gradingScheme.enableFourthSubjectBonus ?? true,
          fourthSubjectDeduction:
            config.gradingScheme.fourthSubjectDeduction ?? 2.0,
          failIfAnyMandatoryFailed:
            config.gradingScheme.failIfAnyMandatoryFailed ?? true,
        });
        if (
          Array.isArray(config.gradingScheme.gradeBands) &&
          config.gradingScheme.gradeBands.length > 0
        ) {
          setGradeBands(
            config.gradingScheme.gradeBands.map((b) => ({
              minPercentage: Number(b.minPercentage ?? b.minPct ?? 0),
              maxPercentage: Math.round(Number(b.maxPercentage ?? b.maxPct ?? 100)),
              letterGrade: String(b.letterGrade ?? b.letter ?? "F"),
              gradePoint: Number(b.gradePoint ?? b.gp ?? 0),
            }))
          );
        }
      }
    }
  }, [config]);

  const showToast = (msg: string) => {
    setStatusBanner(msg);
    toast.success(msg);
    setTimeout(() => setStatusBanner(null), 4000);
  };

  const togglePermission = (role: string, perm: string) => {
    const current = roleMatrix[role] || [];
    const exists = current.includes(perm);
    const updated = exists
      ? current.filter((p) => p !== perm)
      : [...current, perm];
    setRoleMatrix({ ...roleMatrix, [role]: updated });
  };

  const handleSaveRbac = async () => {
    try {
      await updateConfig({ rolePermissions: roleMatrix });
      showToast(
        `Role permissions saved for ${config?.tenantId || "Institution"}. Changes are active immediately!`
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to save role permissions");
    }
  };

  const handleSaveModulesAndSecurity = async () => {
    try {
      await updateConfig({
        featureFlags,
        securitySettings,
      });
      showToast("Campus modules and security settings updated live!");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save modules and security settings");
    }
  };

  const handleSaveGrading = async () => {
    try {
      await updateConfig({
        gradingScheme: {
          ...gradingScheme,
          gradeBands: gradeBands.map((b) => ({
            minPercentage: Number(b.minPercentage),
            maxPercentage: Number(b.maxPercentage),
            letterGrade: b.letterGrade,
            gradePoint: Number(b.gradePoint),
            minPct: Number(b.minPercentage),
            maxPct: Number(b.maxPercentage),
            letter: b.letterGrade,
            gp: Number(b.gradePoint),
          })),
        },
      });
      showToast("5.00 GPA & 4th-Subject grading rules updated live!");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save 5.00 GPA grading rules");
    }
  };

  const handleSaveGatewayCredentials = async () => {
    try {
      await saveCredentials({
        capability: credForm.capability,
        providerCode: credForm.providerCode,
        secrets: {
          apiKey: credForm.apiKey,
          apiSecret: credForm.apiSecret,
          merchantNumber: credForm.merchantNumber,
        },
      });
      setCredForm({ ...credForm, apiKey: "", apiSecret: "" });
      showToast(
        `Encrypted ${credForm.providerCode.toUpperCase()} credentials stored in AES-256-GCM vault!`
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to save gateway credentials");
    }
  };

  // Live 5.00 GPA calculation using current gradeBands & 4th-subject rules
  const evalSimBand = (marks: number, total: number) => {
    const pct = total > 0 ? Math.max(0, Math.min(100, (marks / total) * 100)) : 0;
    for (const b of gradeBands) {
      if (pct >= b.minPercentage && pct <= b.maxPercentage + 0.9999) {
        return { pct, letter: b.letterGrade, gp: Number(b.gradePoint) };
      }
    }
    return { pct, letter: "F", gp: 0 };
  };

  const evaluatedSimSubjects = simSubjects.map((s) => ({
    ...s,
    ...evalSimBand(s.marksObtained, s.totalMarks),
  }));
  const mandatorySubs = evaluatedSimSubjects.filter((s) => !s.isFourthSubject);
  const fourthSub = evaluatedSimSubjects.find((s) => s.isFourthSubject);
  const failedMandatory = mandatorySubs.filter((s) => s.gp <= 0).length;
  const mandatoryGpSum = mandatorySubs.reduce((acc, s) => acc + s.gp, 0);
  const mandatoryCount = Math.max(1, mandatorySubs.length);
  const gpaWithoutFourth =
     gradingScheme.failIfAnyMandatoryFailed && failedMandatory > 0
      ? 0
      : Math.min(gradingScheme.maxGpa, Number((mandatoryGpSum / mandatoryCount).toFixed(2)));
  const fourthBonus =
    gradingScheme.enableFourthSubjectBonus &&
    fourthSub &&
    fourthSub.gp > gradingScheme.fourthSubjectDeduction
      ? Number((fourthSub.gp - gradingScheme.fourthSubjectDeduction).toFixed(2))
      : 0;
  const finalSimGpa =
    gradingScheme.failIfAnyMandatoryFailed && failedMandatory > 0
      ? 0
      : Math.min(
          gradingScheme.maxGpa,
          Number(((mandatoryGpSum + fourthBonus) / mandatoryCount).toFixed(2))
        );

  const handleDownloadSampleMarksheetPdf = async () => {
    setDownloadingPdf(true);
    try {
      const res = await bdApi.generateMarksheetPdf({
        studentNameBn: simStudentName,
        studentCode: simStudentCode,
        subjects: simSubjects,
      });
      if (res?.pdfBase64) {
        const byteChars = atob(res.pdfBase64);
        const byteNumbers = new Array(byteChars.length);
        for (let i = 0; i < byteChars.length; i++) {
          byteNumbers[i] = byteChars.charCodeAt(i);
        }
        const blob = new Blob([new Uint8Array(byteNumbers)], {
          type: res.mimeType || "application/pdf",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `Marksheet_${simStudentCode}_GPA_${finalSimGpa.toFixed(2)}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success("Official 5.00 GPA Bangla Marksheet PDF downloaded!");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to generate marksheet PDF");
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <>
      <Header title="Access, Security & Module Control Center" />
      <main className="mx-auto w-full max-w-[1600px] space-y-5 p-4 sm:p-6 animate-in-page">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl border border-border bg-card">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold">
                  Zero-Code Institution Control Plane
                </h2>
                <Badge variant="outline" className="text-xs">
                  Tenant: {config?.tenantId || "Current"}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Control every role permission, campus module, 5.00 GPA rule,
                QR registration lock, and payment/SMS gateway from one place—no
                code changes or server restarts required.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant={activeTab === "admins" ? "default" : "outline"}
              onClick={() => setActiveTab("admins")}
            >
              <Crown size={14} className="mr-1.5" />
              SuperAdmin &amp; Admins
            </Button>
            <Button
              size="sm"
              variant={activeTab === "rbac" ? "default" : "outline"}
              onClick={() => setActiveTab("rbac")}
            >
              <KeyRound size={14} className="mr-1.5" />
              Role Permissions (RBAC)
            </Button>
            <Button
              size="sm"
              variant={activeTab === "modules" ? "default" : "outline"}
              onClick={() => setActiveTab("modules")}
            >
              <Layers size={14} className="mr-1.5" />
              Modules & Security
            </Button>
            <Button
              size="sm"
              variant={activeTab === "grading" ? "default" : "outline"}
              onClick={() => setActiveTab("grading")}
            >
              <Award size={14} className="mr-1.5" />
              5.00 GPA & Grading
            </Button>
            <Button
              size="sm"
              variant={activeTab === "gateways" ? "default" : "outline"}
              onClick={() => setActiveTab("gateways")}
            >
              <CreditCard size={14} className="mr-1.5" />
              SMS & Payment Gateways
            </Button>
          </div>
        </div>

        {statusBanner && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-success/10 border border-success/30 text-success text-sm font-medium">
            <CheckCircle2 size={16} />
            <span>{statusBanner}</span>
          </div>
        )}

        {/* TAB 0: ORGANIZATION SUPERADMIN (MASTER) & ADMIN MANAGEMENT */}
        {activeTab === "admins" && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Crown size={18} className="text-warning" />
                Organization SuperAdmin (Master) &amp; Admins
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                The Organization SuperAdmin is the master of this organization and manages all admins, their login IDs, passwords, and active status.
              </p>
            </CardHeader>
            <CardContent>
              <OrgAdminsManager />
            </CardContent>
          </Card>
        )}

        {/* TAB 1: DYNAMIC RBAC PERMISSION MATRIX */}
        {activeTab === "rbac" && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Dynamic Role-Based Access Control (RBAC)</CardTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  Select a role below and check/uncheck permissions. Every API
                  endpoint enforces this matrix in real time.
                </p>
              </div>
              <Button size="sm" onClick={handleSaveRbac} disabled={loading}>
                <Save size={14} className="mr-1.5" />
                Save Role Permissions
              </Button>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex flex-wrap gap-2 pb-3 border-b border-border">
                {ROLE_LIST.map((r) => {
                  const count = (roleMatrix[r.key] || []).length;
                  const active = selectedRole === r.key;
                  return (
                    <button
                      key={r.key}
                      type="button"
                      onClick={() => setSelectedRole(r.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all flex items-center gap-2 ${
                        active
                          ? "bg-primary text-white border-primary"
                          : "bg-muted/40 hover:bg-muted border-border"
                      }`}
                    >
                      <span>{r.label}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                          active
                            ? "bg-white/20 text-white"
                            : "bg-primary/10 text-primary"
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {PERMISSION_CATALOG.map((perm) => {
                  const checked = (roleMatrix[selectedRole] || []).includes(
                    perm.code
                  );
                  return (
                    <label
                      key={perm.code}
                      className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                        checked
                          ? "border-primary/50 bg-primary/5"
                          : "border-border hover:bg-muted/30"
                      }`}
                    >
                      <Checkbox
                        className="mt-1"
                        checked={checked}
                        onCheckedChange={() =>
                          togglePermission(selectedRole, perm.code)
                        }
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold">{perm.label}</p>
                        <p className="text-[11px] font-mono text-muted-foreground">
                          {perm.code}
                        </p>
                        <span className="inline-block mt-1 text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                          {perm.group}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}

        {/* TAB 2: CAMPUS MODULES & SECURITY OVERRIDES */}
        {activeTab === "modules" && (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            <Card className="xl:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Campus Modules & Feature Flags</CardTitle>
                  <p className="text-xs text-muted-foreground mt-1">
                    Enable or disable modules for your institution. Disabled
                    modules are automatically hidden from navigation and blocked
                    at the API layer.
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={handleSaveModulesAndSecurity}
                  disabled={loading}
                >
                  <Save size={14} className="mr-1.5" />
                  Save Changes
                </Button>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {FEATURE_META.map((f) => {
                  const enabled = featureFlags[f.key];
                  return (
                    <label
                      key={f.key}
                      className={`flex items-start justify-between gap-3 p-3.5 rounded-xl border cursor-pointer ${
                        enabled
                          ? "border-primary/40 bg-primary/5"
                          : "border-border opacity-75"
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold">
                            {f.title}
                          </span>
                          <Badge
                            variant={enabled ? "default" : "outline"}
                            className="text-[10px]"
                          >
                            {enabled ? "Active" : "Disabled"}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {f.desc}
                        </p>
                      </div>
                      <Checkbox
                        className="mt-1"
                        checked={enabled}
                        onCheckedChange={(val) =>
                          setFeatureFlags({
                            ...featureFlags,
                            [f.key]: Boolean(val),
                          })
                        }
                      />
                    </label>
                  );
                })}
              </CardContent>
            </Card>

            <div className="space-y-5">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Lock size={16} className="text-primary" />
                    Access & Verification Locks
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-border cursor-pointer">
                    <div>
                      <p className="text-xs font-semibold">
                        Allow Signed QR Onboarding
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Allow students & teachers with a single-use signed QR
                        token to self-register.
                      </p>
                    </div>
                    <Checkbox
                      checked={securitySettings.allowQrSelfRegistration}
                      onCheckedChange={(val) =>
                        setSecuritySettings({
                          ...securitySettings,
                          allowQrSelfRegistration: Boolean(val),
                        })
                      }
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-border cursor-pointer">
                    <div>
                      <p className="text-xs font-semibold">
                        Require Accountant TrxID Verification
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Manual bKash/Nagad Send-Money TrxID submissions must be
                        approved by an Accountant before marking paid.
                      </p>
                    </div>
                    <Checkbox
                      checked={
                        securitySettings.requireAccountantTrxVerification
                      }
                      onCheckedChange={(val) =>
                        setSecuritySettings({
                          ...securitySettings,
                          requireAccountantTrxVerification: Boolean(val),
                        })
                      }
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-border cursor-pointer">
                    <div>
                      <p className="text-xs font-semibold">
                        Auto-Activate Student on Tuition Payment
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Automatically transition student status to Active once
                        admission/tuition invoice is paid.
                      </p>
                    </div>
                    <Checkbox
                      checked={securitySettings.autoActivateStudentOnPayment}
                      onCheckedChange={(val) =>
                        setSecuritySettings({
                          ...securitySettings,
                          autoActivateStudentOnPayment: Boolean(val),
                        })
                      }
                    />
                  </label>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* TAB 3: 5.00 GPA & 4TH SUBJECT GRADING SCHEME */}
        {activeTab === "grading" && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>
                  Bangladesh NCTB 5.00 GPA & 4th-Subject Grading Configurator
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  Customize how term GPA, 4th-subject bonus points, and
                  mandatory subject failures are calculated for your marksheets.
                </p>
              </div>
              <Button size="sm" onClick={handleSaveGrading} disabled={loading}>
                <Save size={14} className="mr-1.5" />
                Save Grading Rules
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-border">
                  <div>
                    <p className="text-xs font-semibold">
                      Enable 4th-Subject Bonus
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Add `(4th Subject GP - Deduction)` to total grade points
                      before dividing by mandatory subject count.
                    </p>
                  </div>
                  <Checkbox
                    checked={gradingScheme.enableFourthSubjectBonus}
                    onCheckedChange={(val) =>
                      setGradingScheme({
                        ...gradingScheme,
                        enableFourthSubjectBonus: Boolean(val),
                      })
                    }
                  />
                </label>

                <div className="p-3.5 rounded-xl border border-border">
                  <label className="text-xs font-semibold block mb-1">
                    4th-Subject Deduction Constant (Default: 2.00)
                  </label>
                  <Input
                    type="number"
                    step="0.5"
                    min="0"
                    max="4"
                    value={gradingScheme.fourthSubjectDeduction}
                    onChange={(e) =>
                      setGradingScheme({
                        ...gradingScheme,
                        fourthSubjectDeduction: Number(e.target.value),
                      })
                    }
                  />
                </div>

                <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-border">
                  <div>
                    <p className="text-xs font-semibold">
                      Fail Term if Any Mandatory Subject is Failed (F)
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      If a student scores below 33% (0.00 GP) in any mandatory
                      subject, final GPA is 0.00 (F).
                    </p>
                  </div>
                  <Checkbox
                    checked={gradingScheme.failIfAnyMandatoryFailed}
                    onCheckedChange={(val) =>
                      setGradingScheme({
                        ...gradingScheme,
                        failIfAnyMandatoryFailed: Boolean(val),
                      })
                    }
                  />
                </label>
              </div>

              <div className="rounded-lg border border-border overflow-hidden">
                <div className="flex items-center justify-between bg-muted/40 px-4 py-2.5 border-b border-border">
                  <span className="text-xs font-semibold">
                    Editable 5.00 GPA Grade Scale &amp; Grade Points (GP)
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => {
                      setGradeBands(DEFAULT_GRADE_BANDS);
                      toast.success("Reset to Bangladesh NCTB 5.00 GPA standard");
                    }}
                  >
                    <RotateCcw size={12} className="mr-1.5" />
                    Reset NCTB 5.00 Standard
                  </Button>
                </div>
                <Table className="text-xs">
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead className="h-9">Min Marks (%)</TableHead>
                      <TableHead className="h-9">Max Marks (%)</TableHead>
                      <TableHead className="h-9">Letter Grade</TableHead>
                      <TableHead className="h-9">Grade Point (GP / 5.00)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {gradeBands.map((b, idx) => (
                      <TableRow key={idx}>
                        <TableCell className="py-2">
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            value={b.minPercentage}
                            onChange={(e) =>
                              setGradeBands((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, minPercentage: Number(e.target.value) }
                                    : row
                                )
                              )
                            }
                            className="h-8 w-24 font-mono text-xs"
                          />
                        </TableCell>
                        <TableCell className="py-2">
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            value={b.maxPercentage}
                            onChange={(e) =>
                              setGradeBands((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, maxPercentage: Number(e.target.value) }
                                    : row
                                )
                              )
                            }
                            className="h-8 w-24 font-mono text-xs"
                          />
                        </TableCell>
                        <TableCell className="py-2">
                          <Input
                            value={b.letterGrade}
                            onChange={(e) =>
                              setGradeBands((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, letterGrade: e.target.value } : row
                                )
                              )
                            }
                            className="h-8 w-20 font-bold text-xs"
                          />
                        </TableCell>
                        <TableCell className="py-2">
                          <Input
                            type="number"
                            step="0.25"
                            min={0}
                            max={5}
                            value={b.gradePoint}
                            onChange={(e) =>
                              setGradeBands((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, gradePoint: Number(e.target.value) }
                                    : row
                                )
                              )
                            }
                            className="h-8 w-24 font-mono font-bold text-xs"
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Interactive 5.00 GPA & 4th-Subject Live Simulator & Bangla Marksheet PDF Tester */}
              <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <Calculator size={16} className="text-primary" />
                      Interactive 5.00 GPA &amp; 4th-Subject Bonus Live Calculator
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Test your 5.00 GPA grading rules and 4th-subject bonus in real time, and download an official Bangla 5.00 GPA Marksheet PDF.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleDownloadSampleMarksheetPdf}
                    disabled={downloadingPdf}
                    className="bg-primary hover:bg-primary text-white"
                  >
                    <FileDown size={14} className="mr-1.5" />
                    {downloadingPdf
                      ? "Generating PDF..."
                      : "Download 5.00 GPA Marksheet PDF"}
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="rounded-lg border bg-background p-3">
                    <span className="text-[11px] text-muted-foreground">
                      GPA Without 4th Subject
                    </span>
                    <p className="text-xl font-extrabold font-mono">
                      {gpaWithoutFourth.toFixed(2)} / {gradingScheme.maxGpa.toFixed(2)}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-background p-3">
                    <span className="text-[11px] text-muted-foreground">
                      4th-Subject Bonus Points
                    </span>
                    <p className="text-xl font-extrabold font-mono text-success">
                      +{fourthBonus.toFixed(2)} GP
                    </p>
                  </div>
                  <div className="rounded-lg border bg-background p-3">
                    <span className="text-[11px] text-muted-foreground">
                      Final Term GPA (Capped at 5.00)
                    </span>
                    <p
                      className={`text-xl font-extrabold font-mono ${
                        finalSimGpa > 0 ? "text-primary" : "text-danger"
                      }`}
                    >
                      {finalSimGpa.toFixed(2)} ({finalSimGpa >= 5 ? "A+" : finalSimGpa >= 4 ? "A" : finalSimGpa >= 3.5 ? "A-" : finalSimGpa >= 3 ? "B" : finalSimGpa >= 2 ? "C" : finalSimGpa >= 1 ? "D" : "F"})
                    </p>
                  </div>
                  <div className="rounded-lg border bg-background p-3">
                    <span className="text-[11px] text-muted-foreground">
                      Term Result Status
                    </span>
                    <p className="mt-1">
                      <Badge
                        className={
                          finalSimGpa > 0
                            ? "bg-success text-white"
                            : "bg-danger text-white"
                        }
                      >
                        {finalSimGpa > 0
                          ? "PASSED"
                          : `FAILED (${failedMandatory} Mandatory F)`}
                      </Badge>
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border bg-background overflow-hidden">
                  <Table className="text-xs">
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="h-8">Subject</TableHead>
                        <TableHead className="h-8">Type</TableHead>
                        <TableHead className="h-8">Marks Obtained (out of 100)</TableHead>
                        <TableHead className="h-8">Letter Grade</TableHead>
                        <TableHead className="h-8">Grade Point (GP)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {evaluatedSimSubjects.map((sub, sIdx) => (
                        <TableRow key={sub.subjectCode}>
                          <TableCell className="py-2 font-medium">
                            {sub.subjectName}
                          </TableCell>
                          <TableCell className="py-2">
                            <Badge
                              variant={sub.isFourthSubject ? "secondary" : "outline"}
                              className="text-[10px]"
                            >
                              {sub.isFourthSubject ? "4th Optional" : "Mandatory"}
                            </Badge>
                          </TableCell>
                          <TableCell className="py-2">
                            <Input
                              type="number"
                              min={0}
                              max={100}
                              value={sub.marksObtained}
                              onChange={(e) =>
                                setSimSubjects((prev) =>
                                  prev.map((row, i) =>
                                    i === sIdx
                                      ? {
                                          ...row,
                                          marksObtained: Math.max(
                                            0,
                                            Math.min(100, Number(e.target.value) || 0)
                                          ),
                                        }
                                      : row
                                  )
                                )
                              }
                              className="h-7 w-24 font-mono text-xs"
                            />
                          </TableCell>
                          <TableCell className="py-2 font-bold">
                            <Badge
                              variant={sub.letter === "F" ? "destructive" : "outline"}
                            >
                              {sub.letter}
                            </Badge>
                          </TableCell>
                          <TableCell className="py-2 font-mono font-bold">
                            {sub.gp.toFixed(2)}
                            {sub.isFourthSubject && gradingScheme.enableFourthSubjectBonus && (
                              <span className="ml-2 text-[10px] text-success">
                                (Bonus: +{Math.max(0, sub.gp - gradingScheme.fourthSubjectDeduction).toFixed(2)})
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* TAB 4: ENCRYPTED SMS & PAYMENT GATEWAY CREDENTIALS */}
        {activeTab === "gateways" && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles size={16} className="text-primary" />
                Configure Gateway Credentials (AES-256-GCM Encrypted)
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Store your institution&apos;s own bKash, Nagad, SSLCommerz, or
                BulkSMSBD credentials. Secrets are encrypted at rest via
                AES-256-GCM and never exposed in plain text after saving.
              </p>
            </CardHeader>
            <CardContent className="space-y-3 max-w-xl">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium block mb-1">
                    Gateway Capability
                  </label>
                  <Select
                    value={credForm.capability}
                    onValueChange={(val) => {
                      const cap = val as "payment" | "sms";
                      setCredForm({
                        ...credForm,
                        capability: cap,
                        providerCode:
                          cap === "payment" ? "bkash" : "bulksmsbd",
                      });
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="payment">Payment Gateway</SelectItem>
                      <SelectItem value="sms">SMS Gateway (BTRC)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="text-xs font-medium block mb-1">
                    Provider
                  </label>
                  <Select
                    value={credForm.providerCode}
                    onValueChange={(val) =>
                      setCredForm({
                        ...credForm,
                        providerCode: val,
                      })
                    }
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {credForm.capability === "payment" ? (
                        <>
                          <SelectItem value="bkash">bKash Tokenized Checkout</SelectItem>
                          <SelectItem value="nagad">Nagad Merchant PGW</SelectItem>
                          <SelectItem value="sslcommerz">SSLCommerz</SelectItem>
                          <SelectItem value="aamarpay">aamarPay</SelectItem>
                          <SelectItem value="manual">Manual MFS Send-Money (TrxID)</SelectItem>
                        </>
                      ) : (
                        <>
                          <SelectItem value="bulksmsbd">BulkSMSBD</SelectItem>
                          <SelectItem value="alpha">Alpha SMS BD</SelectItem>
                          <SelectItem value="ssl_wireless">SSL Wireless</SelectItem>
                        </>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium block mb-1">
                  Merchant / Sender Account Number
                </label>
                <Input
                  placeholder="e.g. 017XXXXXXXX or Store ID"
                  value={credForm.merchantNumber}
                  onChange={(e) =>
                    setCredForm({
                      ...credForm,
                      merchantNumber: e.target.value,
                    })
                  }
                />
              </div>

              <div>
                <label className="text-xs font-medium block mb-1">
                  API Key / App Key
                </label>
                <Input
                  type="password"
                  placeholder="Enter API Key (Encrypted on save)"
                  value={credForm.apiKey}
                  onChange={(e) =>
                    setCredForm({ ...credForm, apiKey: e.target.value })
                  }
                />
              </div>

              <div>
                <label className="text-xs font-medium block mb-1">
                  API Secret / Store Password
                </label>
                <Input
                  type="password"
                  placeholder="Enter Secret Key (Encrypted on save)"
                  value={credForm.apiSecret}
                  onChange={(e) =>
                    setCredForm({ ...credForm, apiSecret: e.target.value })
                  }
                />
              </div>

              <div className="pt-2">
                <Button
                  size="sm"
                  onClick={handleSaveGatewayCredentials}
                  disabled={loading}
                >
                  <Save size={14} className="mr-1.5" />
                  Encrypt & Save Credentials
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </main>
    </>
  );
}
