"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Users,
  GraduationCap,
  Briefcase,
  UserCheck,
  Calendar,
  Globe,
  Database,
  CreditCard,
  Shield,
  Power,
  Ban,
  Trash2,
  Save,
  KeyRound,
  Download,
  Sliders,
  Crown,
  UserPlus,
  Eye,
  EyeOff,
  Wand2,
  Check,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  getOrganizationDetails,
  updateOrganization,
  suspendOrganization,
  activateOrganization,
  exportOrganization,
  impersonateOrganization,
  deleteOrganization,
  getTenantGovernance,
  updateTenantGovernance,
  createOrganizationAdmin,
  updateOrganizationAdmin,
  deleteOrganizationAdmin,
  controlOrganizationTrial,
} from "@/lib/api";
import { toast } from "sonner";

const FEATURE_MODULES = [
  {
    key: "coachingBatches",
    label: "Coaching & Batch Management",
    desc: "Batch capacity, waitlist, pro-rated mid-month fees & MCQ exams",
  },
  {
    key: "gpa5Grading",
    label: "Bangladesh 5.00 GPA & 4th Subject",
    desc: "NCTB 5.00 GPA scale, 4th-subject bonus & merit tabulation sheets",
  },
  {
    key: "madrasaTrack",
    label: "Madrasa Track (Dakhil / Alim / Hifz)",
    desc: "Alia & Qawmi madrasa tracks and Arabic medium support",
  },
  {
    key: "onlinePayments",
    label: "MFS TrxID & Online Payment Gateways",
    desc: "bKash, Nagad, Rocket manual TrxID verification & SSLCommerz",
  },
  {
    key: "sms",
    label: "BTRC SMS Gateway & Alerts",
    desc: "Bangla Unicode 70-char SMS wallet & automated guardian alerts",
  },
  {
    key: "library",
    label: "Library & Book Loans",
    desc: "ISBN/Barcode catalogue, issue/return & overdue fine tracking",
  },
  {
    key: "transport",
    label: "Transport & Vehicle Fleet",
    desc: "Routes, stops, vehicle fitness/tax-token expiry alerts",
  },
  {
    key: "hostel",
    label: "Hostel, Rooms & Mess Management",
    desc: "Room/bed allocation, daily meal on/off & bazar cost tracking",
  },
] as const;

export default function OrganizationDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Quota & Per-Student Pricing Editable fields
  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState({
    maxStudents: -1,
    maxGuardians: -1,
    maxTeachers: 10,
    maxClasses: 50,
    maxAdmins: 3,
    billingPlan: "campus_connect",
    perStudentFeeBdt: 15,
    orgStudentShareBdt: 5,
    platformStudentShareBdt: 10,
    guardianPortalFree: true,
    guardianMultiStudentAllowed: true,
  });
  const [saving, setSaving] = useState(false);

  // Per-Tenant Feature Flags & Security Governance
  const [featureFlags, setFeatureFlags] = useState<Record<string, boolean>>({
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
  });
  const [customDomain, setCustomDomain] = useState("");
  const [savingGov, setSavingGov] = useState(false);

  // Impersonation state
  const [impersonateReason, setImpersonateReason] = useState("");
  const [impersonating, setImpersonating] = useState(false);

  // Confirm dialog
  const [confirmAction, setConfirmAction] = useState<
    "suspend" | "activate" | "export" | "delete" | null
  >(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Org SuperAdmins & Admins management state
  const [showAddAdmin, setShowAddAdmin] = useState(false);
  const [showAddPass, setShowAddPass] = useState(false);
  const [newAdminForm, setNewAdminForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    role: "admin" as "superadmin" | "admin",
    position: "Administrator",
  });
  const [editingAdminId, setEditingAdminId] = useState<string | null>(null);
  const [showEditPass, setShowEditPass] = useState(false);
  const [editAdminForm, setEditAdminForm] = useState({
    email: "",
    password: "",
    role: "admin" as "superadmin" | "admin",
  });
  const [adminBusy, setAdminBusy] = useState(false);

  const fetchDetails = async () => {
    try {
      const response = await getOrganizationDetails(id as string);
      setData(response.data);
      const t = response.data.tenant;
      setEditForm({
        maxStudents: t.maxStudents ?? -1,
        maxGuardians: t.maxGuardians ?? -1,
        maxTeachers: t.maxTeachers ?? 10,
        maxClasses: t.maxClasses ?? 50,
        maxAdmins: t.maxAdmins ?? 3,
        billingPlan: t.billingPlan || "campus_connect",
        perStudentFeeBdt: t.perStudentFeeBdt ?? 15,
        orgStudentShareBdt: t.orgStudentShareBdt ?? 5,
        platformStudentShareBdt: t.platformStudentShareBdt ?? 10,
        guardianPortalFree: t.guardianPortalFree ?? true,
        guardianMultiStudentAllowed: t.guardianMultiStudentAllowed ?? true,
      });

      if (t.subdomain) {
        const govRes = await getTenantGovernance(t.subdomain).catch(() => null);
        if (govRes?.data) {
          if (govRes.data.featureFlags) setFeatureFlags(govRes.data.featureFlags);
          if (govRes.data.securitySettings) {
            setSecuritySettings(govRes.data.securitySettings);
          }
          if (govRes.data.customDomain) setCustomDomain(govRes.data.customDomain);
        }
      }
    } catch {
      setError("Failed to fetch organization details.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) fetchDetails();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateOrganization(id as string, editForm);
      toast.success("Organization quotas updated successfully");
      setEditMode(false);
      fetchDetails();
    } catch {
      toast.error("Failed to update organization");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGovernance = async () => {
    if (!data?.tenant?.subdomain) return;
    setSavingGov(true);
    try {
      await updateTenantGovernance(data.tenant.subdomain, {
        customDomain,
        featureFlags,
        securitySettings,
      });
      toast.success(
        `Modules & security policies applied immediately for ${data.tenant.name}!`
      );
    } catch {
      toast.error("Failed to update tenant governance settings");
    } finally {
      setSavingGov(false);
    }
  };

  const handleImpersonate = async () => {
    if (!impersonateReason || impersonateReason.trim().length < 5) {
      toast.error("Please enter a valid audit reason (min 5 characters)");
      return;
    }
    setImpersonating(true);
    try {
      const res = await impersonateOrganization(
        id as string,
        impersonateReason.trim()
      );
      // Open the tenant portal with the token in the URL fragment (never sent to servers or logs).
      const appUrl = process.env.NEXT_PUBLIC_TENANT_APP_URL || "http://localhost:3000";
      window.open(
        `${appUrl}/support-session#tenant=${encodeURIComponent(res.data.tenantSubdomain)}&token=${encodeURIComponent(res.data.token)}`,
        "_blank",
        "noopener,noreferrer"
      );
      toast.success(
        `15-minute ${res.data.mode === "write" ? "WRITE" : "read-only"} support session opened for ${res.data.tenantSubdomain}`
      );
      setImpersonateReason("");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Impersonation failed");
    } finally {
      setImpersonating(false);
    }
  };

  const handleAction = async () => {
    if (!confirmAction) return;
    setActionLoading(true);
    try {
      switch (confirmAction) {
        case "suspend":
          await suspendOrganization(id as string);
          toast.success("Organization suspended");
          break;
        case "activate":
          await activateOrganization(id as string);
          toast.success("Organization activated");
          break;
        case "export":
          await exportOrganization(id as string);
          toast.success(
            "Organization archive exported & 14-day retention hold started"
          );
          break;
        case "delete":
          {
            const reason = prompt("Why should this organization be purged? (min 10 characters)") || "";
            await deleteOrganization(id as string, reason);
            toast.success("Purge requested. A second platform admin must approve it in Approvals.");
            router.push("/dashboard/approvals");
          }
          return;
      }
      fetchDetails();
    } catch (err: any) {
      toast.error(
        err.response?.data?.message || `Failed to ${confirmAction} organization`
      );
    } finally {
      setActionLoading(false);
      setConfirmAction(null);
    }
  };

  const genPass = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#";
    let pw = "Cb@";
    for (let i = 0; i < 9; i++) {
      pw += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return pw;
  };

  const handleCreateOrgAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminBusy(true);
    try {
      await createOrganizationAdmin(id as string, newAdminForm);
      toast.success(
        `${newAdminForm.role === "superadmin" ? "Org SuperAdmin" : "Admin"} created for ${tenant.name}`
      );
      setNewAdminForm({
        firstName: "",
        lastName: "",
        email: "",
        password: "",
        role: "admin",
        position: "Administrator",
      });
      setShowAddAdmin(false);
      fetchDetails();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to create org admin");
    } finally {
      setAdminBusy(false);
    }
  };

  const handleUpdateOrgAdmin = async (userId: string) => {
    setAdminBusy(true);
    try {
      await updateOrganizationAdmin(id as string, userId, {
        email: editAdminForm.email,
        ...(editAdminForm.password ? { password: editAdminForm.password } : {}),
        role: editAdminForm.role,
      });
      toast.success("Organization admin ID & credentials updated");
      setEditingAdminId(null);
      fetchDetails();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to update org admin");
    } finally {
      setAdminBusy(false);
    }
  };

  const handleDeleteOrgAdmin = async (userId: string) => {
    setAdminBusy(true);
    try {
      await deleteOrganizationAdmin(id as string, userId);
      toast.success("Organization admin removed");
      fetchDetails();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to remove org admin");
    } finally {
      setAdminBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 mt-4">
        <Skeleton className="h-12 w-96" />
        <div className="grid grid-cols-3 gap-6">
          <Skeleton className="h-[140px] rounded-xl" />
          <Skeleton className="h-[140px] rounded-xl" />
          <Skeleton className="h-[140px] rounded-xl" />
        </div>
        <Skeleton className="h-[400px] rounded-xl" />
      </div>
    );
  }

  if (error)
    return (
      <div className="p-8 text-center text-destructive">
        {error}
        <br />
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => router.push("/dashboard/organizations")}
        >
          Back to Organizations
        </Button>
      </div>
    );
  if (!data) return null;

  const { tenant, analytics, lists } = data;
  const studentPercent =
    tenant.maxStudents === -1
      ? 10
      : Math.min(100, (analytics.currentStudents / Math.max(1, tenant.maxStudents)) * 100);
  const guardianPercent =
    (tenant.maxGuardians ?? -1) === -1
      ? 10
      : Math.min(
          100,
          ((analytics.currentGuardians || 0) / Math.max(1, tenant.maxGuardians)) * 100
        );
  const teacherPercent =
    tenant.maxTeachers === -1
      ? 10
      : Math.min(100, (analytics.currentTeachers / Math.max(1, tenant.maxTeachers)) * 100);
  const classPercent =
    (tenant.maxClasses ?? 50) === -1
      ? 10
      : Math.min(
          100,
          ((analytics.currentClasses || 0) / Math.max(1, tenant.maxClasses ?? 50)) * 100
        );
  const employeePercent = Math.min(
    100,
    (analytics.currentEmployees / Math.max(1, tenant.maxAdmins)) * 100
  );

  return (
    <div className="space-y-6 mt-2 animate-fade-in">
      {/* ─── Header ─── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Button
            variant="outline"
            size="icon"
            onClick={() => router.push("/dashboard/organizations")}
            className="h-9 w-9"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary font-bold text-lg">
                {tenant.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <h2 className="text-xl font-bold">{tenant.name}</h2>
                <div className="flex items-center gap-2 mt-1">
                  <Badge variant="outline" className="text-xs">
                    <Globe className="h-3 w-3 mr-1" />
                    {tenant.subdomain}.campusbaba.com
                  </Badge>
                  <Badge
                    className={`text-xs ${
                      tenant.subscriptionStatus === "active"
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                        : tenant.subscriptionStatus === "past_due"
                        ? "bg-amber-500/10 text-amber-400 border-amber-500/20"
                        : "bg-red-500/10 text-red-400 border-red-500/20"
                    }`}
                  >
                    {tenant.subscriptionStatus.toUpperCase()}
                  </Badge>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons (Safe Offboarding Pipeline: Suspend -> Export -> Purge) */}
        <div className="flex items-center gap-2 flex-wrap">
          {tenant.subscriptionStatus === "active" ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirmAction("suspend")}
              className="text-amber-400 border-amber-500/20 hover:bg-amber-500/10"
            >
              <Ban className="h-4 w-4 mr-1.5" />
              1. Suspend
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmAction("activate")}
                className="text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/10"
              >
                <Power className="h-4 w-4 mr-1.5" />
                Reactivate
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmAction("export")}
                className="text-cyan-400 border-cyan-500/20 hover:bg-cyan-500/10"
              >
                <Download className="h-4 w-4 mr-1.5" />
                2. Export Archive
              </Button>
            </>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setConfirmAction("delete")}
            className="text-red-400 border-red-500/20 hover:bg-red-500/10"
          >
            <Trash2 className="h-4 w-4 mr-1.5" />
            3. Verified Purge
          </Button>
        </div>
      </div>

      {/* ─── Trial Mode & Subscription Lifecycle Control (RMS Control Plane) ─── */}
      <Card className="border-amber-500/30 bg-amber-500/5">
        <CardContent className="p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className={
                  tenant.subscriptionStatus === "trialing"
                    ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                    : tenant.subscriptionStatus === "past_due"
                    ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                    : "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                }
              >
                {tenant.subscriptionStatus.toUpperCase()}
              </Badge>
              <span className="text-sm font-semibold">
                Trial &amp; Subscription Lifecycle Control
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {tenant.subscriptionStatus === "trialing" && tenant.trialEndsAt ? (
                <>
                  Free trial ends on{" "}
                  <strong className="text-foreground">
                    {new Date(tenant.trialEndsAt).toLocaleString()}
                  </strong>
                  . You can expire the trial immediately to require bKash/Bank payment, or extend it.
                </>
              ) : tenant.subscriptionStatus === "past_due" ? (
                <>
                  Trial / subscription is currently <strong className="text-rose-400">EXPIRED (past_due)</strong>. The organization must pay via bKash / QR or Bank, or you can restart/extend their trial here.
                </>
              ) : (
                <>
                  Paid subscription is active
                  {tenant.currentPeriodEnd
                    ? ` until ${new Date(tenant.currentPeriodEnd).toLocaleDateString()}`
                    : ""}
                  . You can switch them to trial or expire their trial anytime.
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="border-rose-500/30 text-rose-400 hover:bg-rose-500/10"
              onClick={async () => {
                try {
                  await controlOrganizationTrial(String(id), "expire");
                  toast.success("Trial expired! Organization now requires payment.");
                  fetchDetails();
                } catch (e: any) {
                  toast.error(e?.response?.data?.message || "Failed to expire trial");
                }
              }}
            >
              Expire Trial Now
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="border-amber-500/30 text-amber-400 hover:bg-amber-500/10"
              onClick={async () => {
                try {
                  await controlOrganizationTrial(String(id), "extend", 7);
                  toast.success("Extended trial by +7 days");
                  fetchDetails();
                } catch (e: any) {
                  toast.error(e?.response?.data?.message || "Failed to extend trial");
                }
              }}
            >
              Extend +7 Days
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  await controlOrganizationTrial(String(id), "restart");
                  toast.success("Restarted 7-day free trial");
                  fetchDetails();
                } catch (e: any) {
                  toast.error(e?.response?.data?.message || "Failed to restart trial");
                }
              }}
            >
              Restart 7-Day Trial
            </Button>
            <Button
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={async () => {
                try {
                  await controlOrganizationTrial(String(id), "activate", 30);
                  toast.success("Activated paid subscription for 30 days");
                  fetchDetails();
                } catch (e: any) {
                  toast.error(e?.response?.data?.message || "Failed to activate subscription");
                }
              }}
            >
              Activate Paid (30d)
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* ─── Quota Usage (Students, Guardians, Teachers, Classes, Admins) ─── */}
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
        <Card className="border-border/50">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium">Students</CardTitle>
            <GraduationCap className="h-4 w-4 text-indigo-400" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">
              {analytics.currentStudents}{" "}
              <span className="text-xs text-muted-foreground font-normal">
                / {tenant.maxStudents === -1 ? "Unlimited (∞)" : tenant.maxStudents}
              </span>
            </div>
            <Progress value={studentPercent} className="mt-2.5 h-1.5" />
            <p className="text-[11px] text-muted-foreground mt-1.5">
              ৳{tenant.perStudentFeeBdt ?? 15}/stu (৳{tenant.orgStudentShareBdt ?? 5} Org / ৳{tenant.platformStudentShareBdt ?? 10} Ours)
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/50">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium">Guardians (Free Portal)</CardTitle>
            <Users className="h-4 w-4 text-cyan-400" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">
              {analytics.currentGuardians || 0}{" "}
              <span className="text-xs text-muted-foreground font-normal">
                / {(tenant.maxGuardians ?? -1) === -1 ? "Unlimited (∞)" : tenant.maxGuardians}
              </span>
            </div>
            <Progress value={guardianPercent} className="mt-2.5 h-1.5" />
            <p className="text-[11px] text-emerald-400 mt-1.5">
              {tenant.guardianMultiStudentAllowed !== false
                ? "1 Guardian → Multiple Students"
                : "Strict 1 Guardian : 1 Student"}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/50">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium">Teachers</CardTitle>
            <Briefcase className="h-4 w-4 text-violet-400" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">
              {analytics.currentTeachers}{" "}
              <span className="text-xs text-muted-foreground font-normal">
                / {tenant.maxTeachers === -1 ? "Unlimited (∞)" : tenant.maxTeachers}
              </span>
            </div>
            <Progress value={teacherPercent} className="mt-2.5 h-1.5" />
            <p className="text-[11px] text-muted-foreground mt-1.5">
              {tenant.maxTeachers === -1 ? "Unlimited" : `${teacherPercent.toFixed(0)}% capacity used`}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/50">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium">Classes / Batches</CardTitle>
            <Database className="h-4 w-4 text-amber-400" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">
              {analytics.currentClasses || 0}{" "}
              <span className="text-xs text-muted-foreground font-normal">
                / {(tenant.maxClasses ?? 50) === -1 ? "Unlimited (∞)" : tenant.maxClasses ?? 50}
              </span>
            </div>
            <Progress value={classPercent} className="mt-2.5 h-1.5" />
            <p className="text-[11px] text-muted-foreground mt-1.5">
              {(tenant.maxClasses ?? 50) === -1 ? "Unlimited" : `${classPercent.toFixed(0)}% capacity used`}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/50">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium">Admins / Staff</CardTitle>
            <UserCheck className="h-4 w-4 text-emerald-400" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">
              {analytics.currentEmployees}{" "}
              <span className="text-xs text-muted-foreground font-normal">
                / {tenant.maxAdmins}
              </span>
            </div>
            <Progress value={employeePercent} className="mt-2.5 h-1.5" />
            <p className="text-[11px] text-muted-foreground mt-1.5">
              {employeePercent.toFixed(0)}% capacity used
            </p>
          </CardContent>
        </Card>
      </div>

      {/* ─── Per-Tenant Feature Flags, Security Overrides & Impersonation ─── */}
      <Card className="border-border/50">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Sliders className="h-4 w-4 text-primary" />
              Organization Modules, Security Policies & Audited Impersonation
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-1">
              Enable or disable specific Bangladesh campus modules and security controls for {tenant.name} in real time.
            </p>
          </div>
          <Button
            size="sm"
            onClick={handleSaveGovernance}
            disabled={savingGov}
            className="gradient-primary text-white"
          >
            <Save className="h-3.5 w-3.5 mr-1.5" />
            {savingGov ? "Saving..." : "Apply Module & Security Config"}
          </Button>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Module Toggles Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {FEATURE_MODULES.map((mod) => (
              <div
                key={mod.key}
                className="flex items-start justify-between p-3 rounded-lg border border-border/50 bg-secondary/20"
              >
                <div className="pr-2">
                  <p className="text-xs font-semibold">{mod.label}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                    {mod.desc}
                  </p>
                </div>
                <Switch
                  checked={!!featureFlags[mod.key]}
                  onCheckedChange={(v) =>
                    setFeatureFlags({ ...featureFlags, [mod.key]: v })
                  }
                />
              </div>
            ))}
          </div>

          {/* Security Overrides + Custom Domain + Audited Impersonation */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2 border-t border-border/40">
            <div className="space-y-2">
              <Label className="text-xs">Verified Custom Domain (Optional)</Label>
              <Input
                placeholder="e.g. portal.dhakapublic.edu.bd"
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
                className="text-xs font-mono"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs">Tenant Security Policies</Label>
              <div className="flex flex-col gap-2 text-xs">
                <label className="flex items-center justify-between p-2 rounded border border-border/50">
                  <span>Allow QR Self-Registration Invites</span>
                  <Switch
                    checked={securitySettings.allowQrSelfRegistration}
                    onCheckedChange={(v) =>
                      setSecuritySettings({
                        ...securitySettings,
                        allowQrSelfRegistration: v,
                      })
                    }
                  />
                </label>
                <label className="flex items-center justify-between p-2 rounded border border-border/50">
                  <span>Require Accountant Verification on MFS TrxID</span>
                  <Switch
                    checked={securitySettings.requireAccountantTrxVerification}
                    onCheckedChange={(v) =>
                      setSecuritySettings({
                        ...securitySettings,
                        requireAccountantTrxVerification: v,
                      })
                    }
                  />
                </label>
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                Time-Boxed (15m) Audited Impersonation
              </Label>
              <div className="flex gap-2">
                <Input
                  placeholder="Enter support ticket / audit reason..."
                  value={impersonateReason}
                  onChange={(e) => setImpersonateReason(e.target.value)}
                  className="text-xs"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleImpersonate}
                  disabled={impersonating}
                  className="shrink-0 border-amber-500/30 text-amber-400 hover:bg-amber-500/10"
                >
                  {impersonating ? "Issuing..." : "Impersonate"}
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground">
                Every action taken during impersonation is recorded in the platform audit log.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ─── Info & Quota Controls ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="border-border/50">
          <CardHeader>
            <CardTitle className="text-base font-semibold">
              Organization Info
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-muted-foreground mb-1">
                  <Shield className="h-3 w-3 inline mr-1" />
                  Tenant ID
                </p>
                <code className="text-sm font-mono bg-secondary/50 px-2 py-1 rounded">
                  {tenant._id}
                </code>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">
                  <Globe className="h-3 w-3 inline mr-1" />
                  Subdomain
                </p>
                <p className="text-sm font-medium">
                  {tenant.subdomain}.campusbaba.com
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">
                  <CreditCard className="h-3 w-3 inline mr-1" />
                  Billing Plan
                </p>
                <p className="text-sm font-medium capitalize">
                  {tenant.billingPlan}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">
                  <Calendar className="h-3 w-3 inline mr-1" />
                  Registered
                </p>
                <p className="text-sm font-medium">
                  {new Date(tenant.createdAt).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Quota & Per-Student Revenue Split Controls */}
        <Card className="border-border/50">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base font-semibold">
                Quotas, Tier Limits & Per-Student Pricing Split
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Set `-1` for Unlimited. Guardian portal is always free.
              </p>
            </div>
            {!editMode ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditMode(true)}
              >
                <Save className="h-3.5 w-3.5 mr-1.5" />
                Edit Quotas & Pricing
              </Button>
            ) : (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setEditMode(false)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={handleSave}
                  disabled={saving}
                  className="gradient-primary text-white"
                >
                  {saving ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground">
                  Subscription Tier
                </Label>
                <Select
                  value={editForm.billingPlan}
                  onValueChange={(val) => {
                    const nextPlan = val || "campus_connect";
                    const presets: Record<string, Partial<typeof editForm>> = {
                      individual_tutor: {
                        maxTeachers: 1,
                        maxStudents: -1,
                        maxGuardians: -1,
                        maxClasses: 20,
                        perStudentFeeBdt: 15,
                        orgStudentShareBdt: 5,
                        platformStudentShareBdt: 10,
                      },
                      sme_coaching: {
                        maxTeachers: 10,
                        maxStudents: -1,
                        maxGuardians: -1,
                        maxClasses: 60,
                        perStudentFeeBdt: 15,
                        orgStudentShareBdt: 5,
                        platformStudentShareBdt: 10,
                      },
                      campus_connect: {
                        maxTeachers: 100,
                        maxStudents: -1,
                        maxGuardians: -1,
                        maxClasses: 150,
                        perStudentFeeBdt: 15,
                        orgStudentShareBdt: 5,
                        platformStudentShareBdt: 10,
                      },
                    };
                    setEditForm({
                      ...editForm,
                      billingPlan: nextPlan,
                      ...(presets[nextPlan] || {}),
                    });
                  }}
                  disabled={!editMode}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="individual_tutor">
                      Individual Tutor (1 Teacher, ∞ Students)
                    </SelectItem>
                    <SelectItem value="sme_coaching">
                      SME Coaching Plan (10 Teachers)
                    </SelectItem>
                    <SelectItem value="campus_connect">
                      Campus Connect (Schools & Colleges)
                    </SelectItem>
                    <SelectItem value="starter">Starter School</SelectItem>
                    <SelectItem value="postpaid">Standard Postpaid</SelectItem>
                    <SelectItem value="prepaid">Standard Prepaid</SelectItem>
                    <SelectItem value="coaching_pro">Coaching Pro</SelectItem>
                    <SelectItem value="enterprise">Enterprise Suite</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">
                  Max Students (-1 = ∞)
                </Label>
                <Input
                  type="number"
                  value={editForm.maxStudents}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      maxStudents: +e.target.value,
                    })
                  }
                  disabled={!editMode}
                  className="mt-1"
                />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">
                  Max Guardians (-1 = ∞ Free)
                </Label>
                <Input
                  type="number"
                  value={editForm.maxGuardians}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      maxGuardians: +e.target.value,
                    })
                  }
                  disabled={!editMode}
                  className="mt-1"
                />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">
                  Max Teachers
                </Label>
                <Input
                  type="number"
                  value={editForm.maxTeachers}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      maxTeachers: +e.target.value,
                    })
                  }
                  disabled={!editMode}
                  className="mt-1"
                />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">
                  Max Classes / Batches
                </Label>
                <Input
                  type="number"
                  value={editForm.maxClasses}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      maxClasses: +e.target.value,
                    })
                  }
                  disabled={!editMode}
                  className="mt-1"
                />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">
                  Max Admins / Staff
                </Label>
                <Input
                  type="number"
                  value={editForm.maxAdmins}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      maxAdmins: +e.target.value,
                    })
                  }
                  disabled={!editMode}
                  className="mt-1"
                />
              </div>
            </div>

            {/* Per-Student Revenue Split Controls */}
            <div className="pt-3 border-t border-border/40 grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground">
                  Per-Student Total Charge (৳)
                </Label>
                <Input
                  type="number"
                  value={editForm.perStudentFeeBdt}
                  onChange={(e) => {
                    const total = +e.target.value;
                    const orgShare = editForm.orgStudentShareBdt;
                    setEditForm({
                      ...editForm,
                      perStudentFeeBdt: total,
                      platformStudentShareBdt: Math.max(0, total - orgShare),
                    });
                  }}
                  disabled={!editMode}
                  className="mt-1"
                />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">
                  Organization Share (৳)
                </Label>
                <Input
                  type="number"
                  value={editForm.orgStudentShareBdt}
                  onChange={(e) => {
                    const orgShare = +e.target.value;
                    setEditForm({
                      ...editForm,
                      orgStudentShareBdt: orgShare,
                      platformStudentShareBdt: Math.max(
                        0,
                        editForm.perStudentFeeBdt - orgShare
                      ),
                    });
                  }}
                  disabled={!editMode}
                  className="mt-1"
                />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">
                  CampusBaba Share (৳ Ours)
                </Label>
                <Input
                  type="number"
                  value={editForm.platformStudentShareBdt}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      platformStudentShareBdt: +e.target.value,
                    })
                  }
                  disabled={!editMode}
                  className="mt-1"
                />
              </div>
            </div>

            {/* Guardian Portal Multi-Student Policy */}
            <div className="pt-2 flex items-center justify-between text-xs p-2.5 rounded-lg border border-border/50 bg-secondary/20">
              <div>
                <p className="font-semibold">
                  Guardian Multi-Student Monitoring (Free Guardian Portal)
                </p>
                <p className="text-[11px] text-muted-foreground">
                  When enabled, one Guardian account can monitor multiple siblings. When disabled, enforces 1 Guardian : 1 Student.
                </p>
              </div>
              <Switch
                checked={editForm.guardianMultiStudentAllowed}
                disabled={!editMode}
                onCheckedChange={(v) =>
                  setEditForm({ ...editForm, guardianMultiStudentAllowed: v })
                }
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ─── Member Tables ─── */}
      <Card className="border-border/50">
        <Tabs defaultValue="admins">
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <CardTitle className="text-base font-semibold">
                Organization Masters, Admins &amp; Members
              </CardTitle>
              <TabsList>
                <TabsTrigger value="admins" className="text-xs">
                  <Crown className="h-3.5 w-3.5 mr-1.5" />
                  SuperAdmins &amp; Admins ({(lists.admins || []).length})
                </TabsTrigger>
                <TabsTrigger value="students" className="text-xs">
                  <GraduationCap className="h-3.5 w-3.5 mr-1.5" />
                  Students ({lists.students.length})
                </TabsTrigger>
                <TabsTrigger value="teachers" className="text-xs">
                  <Briefcase className="h-3.5 w-3.5 mr-1.5" />
                  Teachers ({lists.teachers.length})
                </TabsTrigger>
                <TabsTrigger value="employees" className="text-xs">
                  <Users className="h-3.5 w-3.5 mr-1.5" />
                  Employees ({lists.employees.length})
                </TabsTrigger>
              </TabsList>
            </div>
          </CardHeader>

          <CardContent>
            <TabsContent value="admins" className="mt-0 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-border/50">
                <p className="text-xs text-muted-foreground">
                  Set up the Organization SuperAdmin (master) and Admins. Login IDs and passwords can be changed anytime.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant={showAddAdmin ? "outline" : "default"}
                  onClick={() => setShowAddAdmin((v) => !v)}
                  className="h-8 text-xs shrink-0"
                >
                  {showAddAdmin ? (
                    <>
                      <X className="h-3.5 w-3.5 mr-1" /> Cancel
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-3.5 w-3.5 mr-1" /> Add SuperAdmin / Admin
                    </>
                  )}
                </Button>
              </div>

              {showAddAdmin && (
                <form
                  onSubmit={handleCreateOrgAdmin}
                  className="rounded-lg border border-border p-4 bg-secondary/20 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">First Name *</Label>
                      <Input
                        required
                        value={newAdminForm.firstName}
                        onChange={(e) =>
                          setNewAdminForm({ ...newAdminForm, firstName: e.target.value })
                        }
                        placeholder="First name"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Last Name *</Label>
                      <Input
                        required
                        value={newAdminForm.lastName}
                        onChange={(e) =>
                          setNewAdminForm({ ...newAdminForm, lastName: e.target.value })
                        }
                        placeholder="Last name"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Role *</Label>
                      <Select
                        value={newAdminForm.role}
                        onValueChange={(v) =>
                          setNewAdminForm({
                            ...newAdminForm,
                            role: v as "superadmin" | "admin",
                          })
                        }
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="superadmin">Org Master (SuperAdmin)</SelectItem>
                          <SelectItem value="admin">Org Admin</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Login ID (Email) *</Label>
                      <Input
                        required
                        type="email"
                        value={newAdminForm.email}
                        onChange={(e) =>
                          setNewAdminForm({ ...newAdminForm, email: e.target.value })
                        }
                        placeholder="master@org.edu.bd"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">Password *</Label>
                        <button
                          type="button"
                          onClick={() => {
                            setNewAdminForm({ ...newAdminForm, password: genPass() });
                            setShowAddPass(true);
                          }}
                          className="text-[11px] text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Wand2 className="h-3 w-3" /> Gen
                        </button>
                      </div>
                      <div className="relative">
                        <Input
                          required
                          minLength={6}
                          type={showAddPass ? "text" : "password"}
                          value={newAdminForm.password}
                          onChange={(e) =>
                            setNewAdminForm({ ...newAdminForm, password: e.target.value })
                          }
                          placeholder="Min 6 chars"
                          className="h-8 text-xs pr-8"
                        />
                        <button
                          type="button"
                          onClick={() => setShowAddPass((s) => !s)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground"
                        >
                          {showAddPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" size="sm" disabled={adminBusy} className="h-8 text-xs">
                      {adminBusy ? "Creating..." : "Create Account"}
                    </Button>
                  </div>
                </form>
              )}

              <Table>
                <TableHeader>
                  <TableRow className="border-border/50">
                    <TableHead>Name</TableHead>
                    <TableHead>Login ID (Email)</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(lists.admins || []).length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                        No SuperAdmins or Admins configured yet.
                      </TableCell>
                    </TableRow>
                  )}
                  {(lists.admins || []).map((adm: any) => {
                    const isEditing = editingAdminId === adm.id;
                    return (
                      <TableRow key={adm.id} className="border-border/30">
                        <TableCell className="font-medium">
                          <div>{adm.name}</div>
                          <div className="text-[11px] text-muted-foreground">{adm.position}</div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {isEditing ? (
                            <div className="space-y-1.5">
                              <Input
                                type="email"
                                value={editAdminForm.email}
                                onChange={(e) =>
                                  setEditAdminForm({ ...editAdminForm, email: e.target.value })
                                }
                                className="h-7 text-xs font-mono"
                              />
                              <div className="flex items-center gap-1">
                                <div className="relative flex-1">
                                  <Input
                                    type={showEditPass ? "text" : "password"}
                                    value={editAdminForm.password}
                                    onChange={(e) =>
                                      setEditAdminForm({ ...editAdminForm, password: e.target.value })
                                    }
                                    placeholder="New password (optional)"
                                    className="h-7 text-xs pr-7"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowEditPass((s) => !s)}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground"
                                  >
                                    {showEditPass ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                  </button>
                                </div>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setEditAdminForm({ ...editAdminForm, password: genPass() });
                                    setShowEditPass(true);
                                  }}
                                  className="h-7 px-2 text-[11px]"
                                >
                                  Gen
                                </Button>
                              </div>
                            </div>
                          ) : (
                            adm.email
                          )}
                        </TableCell>
                        <TableCell>
                          {isEditing ? (
                            <Select
                              value={editAdminForm.role}
                              onValueChange={(v) =>
                                setEditAdminForm({
                                  ...editAdminForm,
                                  role: v as "superadmin" | "admin",
                                })
                              }
                            >
                              <SelectTrigger className="h-7 text-xs w-36">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="superadmin">Master SuperAdmin</SelectItem>
                                <SelectItem value="admin">Admin</SelectItem>
                              </SelectContent>
                            </Select>
                          ) : (
                            <Badge
                              variant={adm.role === "superadmin" ? "default" : "secondary"}
                              className={`text-[11px] ${
                                adm.role === "superadmin" ? "bg-amber-600 text-white" : ""
                              }`}
                            >
                              {adm.role === "superadmin" ? "Master SuperAdmin" : "Admin"}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={adm.isActive ? "outline" : "destructive"} className="text-xs">
                            {adm.isActive ? "Active" : "Suspended"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right space-x-1.5">
                          {isEditing ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => handleUpdateOrgAdmin(adm.id)}
                                disabled={adminBusy}
                                className="h-7 px-2.5 text-xs"
                              >
                                <Check className="h-3 w-3 mr-1" /> Save
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setEditingAdminId(null)}
                                className="h-7 px-2 text-xs"
                              >
                                Cancel
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setEditingAdminId(adm.id);
                                  setShowEditPass(false);
                                  setEditAdminForm({
                                    email: adm.email,
                                    password: "",
                                    role: adm.role,
                                  });
                                }}
                                className="h-7 px-2.5 text-xs"
                              >
                                <KeyRound className="h-3 w-3 mr-1" /> Change ID / Pass
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => handleDeleteOrgAdmin(adm.id)}
                                disabled={adminBusy}
                                className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TabsContent>
            <TabsContent value="students" className="mt-0">
              <Table>
                <TableHeader>
                  <TableRow className="border-border/50">
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Joined</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lists.students.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={4}
                        className="text-center text-muted-foreground py-8"
                      >
                        No students enrolled
                      </TableCell>
                    </TableRow>
                  )}
                  {lists.students.slice(0, 20).map((student: any) => (
                    <TableRow key={student._id} className="border-border/30">
                      <TableCell className="font-medium">
                        {student.firstName} {student.lastName}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {student.email || "N/A"}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-xs">
                          {student.status || "active"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {student.createdAt
                          ? new Date(student.createdAt).toLocaleDateString()
                          : "N/A"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TabsContent>

            <TabsContent value="teachers" className="mt-0">
              <Table>
                <TableHeader>
                  <TableRow className="border-border/50">
                    <TableHead>Name</TableHead>
                    <TableHead>Department</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Joined</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lists.teachers.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={4}
                        className="text-center text-muted-foreground py-8"
                      >
                        No teachers added
                      </TableCell>
                    </TableRow>
                  )}
                  {lists.teachers.slice(0, 20).map((teacher: any) => (
                    <TableRow key={teacher._id} className="border-border/30">
                      <TableCell className="font-medium">
                        {teacher.firstName} {teacher.lastName}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {teacher.department || "N/A"}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-xs">
                          {teacher.status || "active"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {teacher.createdAt
                          ? new Date(teacher.createdAt).toLocaleDateString()
                          : "N/A"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TabsContent>

            <TabsContent value="employees" className="mt-0">
              <Table>
                <TableHeader>
                  <TableRow className="border-border/50">
                    <TableHead>Name</TableHead>
                    <TableHead>Position</TableHead>
                    <TableHead>Department</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lists.employees.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={4}
                        className="text-center text-muted-foreground py-8"
                      >
                        No employees found
                      </TableCell>
                    </TableRow>
                  )}
                  {lists.employees.slice(0, 20).map((emp: any) => (
                    <TableRow key={emp._id} className="border-border/30">
                      <TableCell className="font-medium">
                        {emp.firstName} {emp.lastName}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {emp.position || "N/A"}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {emp.department || "N/A"}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-xs">
                          {emp.status || "active"}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TabsContent>
          </CardContent>
        </Tabs>
      </Card>

      {/* ─── Confirm Dialog ─── */}
      {confirmAction && (
        <ConfirmDialog
          open={!!confirmAction}
          onOpenChange={() => setConfirmAction(null)}
          title={
            confirmAction === "delete"
              ? `Purge ${tenant.name}?`
              : confirmAction === "export"
              ? `Export Archive for ${tenant.name}?`
              : confirmAction === "suspend"
              ? `Suspend ${tenant.name}?`
              : `Activate ${tenant.name}?`
          }
          description={
            confirmAction === "delete"
              ? "This will permanently purge R2 storage objects under tenants/{subdomain}/ and remove all tenant records."
              : confirmAction === "export"
              ? "This generates a verified SHA-256 export manifest and begins the retention hold before final purge."
              : confirmAction === "suspend"
              ? "This will immediately block platform access for this organization."
              : "This will restore platform access for this organization."
          }
          confirmLabel={
            confirmAction === "delete"
              ? "Purge Tenant"
              : confirmAction === "export"
              ? "Export Archive"
              : confirmAction === "suspend"
              ? "Suspend"
              : "Activate"
          }
          variant={confirmAction === "delete" ? "danger" : "warning"}
          loading={actionLoading}
          onConfirm={handleAction}
        />
      )}
    </div>
  );
}
