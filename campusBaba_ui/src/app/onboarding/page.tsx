"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import {
  Building2,
  Crown,
  CreditCard,
  Sliders,
  Rocket,
  Check,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Eye,
  EyeOff,
  Wand2,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Copy,
  ShieldCheck,
  Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/lib/toast";
import { Turnstile } from "@/components/reusable/Turnstile";
import { DEFAULT_API_URL } from "@/lib/tenantHost";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL;

const STEPS = [
  { id: 1, title: "Create Organization", subtitle: "Identity & subdomain", icon: Building2 },
  { id: 2, title: "SuperAdmin Master", subtitle: "Owner login ID & pass", icon: Crown },
  { id: 3, title: "Plan & 7-Day Trial", subtitle: "1 week free trial", icon: CreditCard },
  { id: 4, title: "Configure Settings", subtitle: "Modules & grading", icon: Sliders },
  { id: 5, title: "Review & Launch", subtitle: "Start using immediately", icon: Rocket },
] as const;

const INSTITUTION_TYPES = [
  { value: "school", label: "School (Primary / High School)", presetPlan: "campus_connect" },
  { value: "coaching", label: "Coaching Center / Batch Tutor", presetPlan: "sme_coaching" },
  { value: "college", label: "College (HSC / Degree)", presetPlan: "campus_connect" },
  { value: "madrasa_alia", label: "Alia Madrasa (Dakhil / Alim)", presetPlan: "campus_connect" },
  { value: "madrasa_qawmi", label: "Qawmi / Hifz Madrasa", presetPlan: "sme_coaching" },
  { value: "english_medium", label: "English Medium (O/A Level)", presetPlan: "campus_connect" },
] as const;

const MODULE_OPTIONS = [
  {
    key: "coachingBatches",
    label: "Coaching Batches & Study Library",
    desc: "Subject-wise batches, PDF lecture sheets, MCQ auto-grading & homework",
  },
  {
    key: "gpa5Grading",
    label: "Bangladesh NCTB 5.00 GPA & 4th Subject",
    desc: "Board standard 5.00 GPA scale, 4th-subject bonus & tabulation sheets",
  },
  {
    key: "onlinePayments",
    label: "bKash / Nagad / Rocket Fee Collection",
    desc: "Student tuition collection with TrxID verification & invoices",
  },
  {
    key: "sms",
    label: "BTRC SMS Gateway & Guardian Alerts",
    desc: "Bangla Unicode SMS notifications for attendance, dues & results",
  },
  {
    key: "library",
    label: "Library & Book Circulation",
    desc: "Book catalogue, student/teacher issue-return & overdue fine tracking",
  },
  {
    key: "madrasaTrack",
    label: "Madrasa Track (Dakhil / Alim / Hifz)",
    desc: "Specialized Madrasa curriculum & Arabic grading support",
  },
  {
    key: "transport",
    label: "Transport & School Bus Routes",
    desc: "Route stops, vehicle tracking & monthly transport fee mapping",
  },
  {
    key: "hostel",
    label: "Hostel, Rooms & Dining Mess",
    desc: "Dormitory bed allocation & daily meal on/off billing",
  },
] as const;

export default function OnboardingStepperPage() {
  const router = useRouter();
  const [step, setStep] = useState<number>(1);

  // Public plans & trial config from API
  const [plans, setPlans] = useState<any[]>([]);
  const [trialDays, setTrialDays] = useState<number>(7);
  const [baseDomain, setBaseDomain] = useState<string>("campusbaba.com");

  // Step 1: Organization Identity
  const [orgForm, setOrgForm] = useState({
    name: "",
    shortName: "",
    institutionType: "school",
    subdomain: "",
    eiin: "",
    phone: "",
    address: "",
  });
  const [slugEditedManually, setSlugEditedManually] = useState(false);
  const [slugCheck, setSlugCheck] = useState<{
    checking: boolean;
    available: boolean | null;
    reason?: string;
  }>({ checking: false, available: null });

  // Step 2: Master SuperAdmin Account
  const [accountForm, setAccountForm] = useState({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [showPass, setShowPass] = useState(false);

  // Step 3: Plan
  const [selectedPlanCode, setSelectedPlanCode] = useState("campus_connect");

  // Step 4: Settings & Feature Modules
  const [settingsForm, setSettingsForm] = useState({
    gradingScheme: "gpa5" as "gpa5" | "percentage",
    academicYearStartMonth: 1,
    weekendDays: ["friday", "saturday"] as string[],
    language: "en" as "en" | "bn",
    features: {
      coachingBatches: true,
      gpa5Grading: true,
      onlinePayments: true,
      sms: true,
      library: true,
      madrasaTrack: false,
      transport: false,
      hostel: false,
    } as Record<string, boolean>,
  });

  // Step 5: Submission & Launch
  const [submitting, setSubmitting] = useState(false);
  const [launchedOrg, setLaunchedOrg] = useState<{
    subdomain: string;
    trialEndsAt: string;
    trialDays: number;
  } | null>(null);
  const [autoLoggingIn, setAutoLoggingIn] = useState(false);

  // Anti-abuse: human verification + owner mobile OTP (when the platform requires them)
  const [requiresOtp, setRequiresOtp] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);

  const sendOtp = async () => {
    setSendingOtp(true);
    try {
      const res = await fetch(`${API_BASE}/public/signup/send-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: ownerPhone.trim(), turnstileToken }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Could not send the code");
      setOtpSent(true);
      toast.success(data.message);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSendingOtp(false);
    }
  };

  // Fetch public plans on mount
  useEffect(() => {
    fetch(`${API_BASE}/public/plans`)
      .then((r) => r.json())
      .then((res) => {
        if (res?.success && res.data) {
          setPlans(res.data.plans || []);
          if (res.data.trialDays !== undefined) setTrialDays(res.data.trialDays);
          if (res.data.baseDomain) setBaseDomain(res.data.baseDomain);
          setRequiresOtp(!!res.data.signupRequiresOtp);
        }
      })
      .catch(() => {});
  }, []);

  // Live subdomain availability check
  useEffect(() => {
    const slug = orgForm.subdomain.trim().toLowerCase();
    if (!slug || slug.length < 3) {
      setSlugCheck({
        checking: false,
        available: slug.length > 0 ? false : null,
        reason: slug.length > 0 ? "Use at least 3 characters" : undefined,
      });
      return;
    }
    setSlugCheck((prev) => ({ ...prev, checking: true }));
    const timer = setTimeout(() => {
      fetch(`${API_BASE}/public/check-subdomain/${encodeURIComponent(slug)}`)
        .then((r) => r.json())
        .then((res) => {
          if (res?.success && res.data) {
            setSlugCheck({
              checking: false,
              available: Boolean(res.data.available),
              reason: res.data.reason,
            });
          }
        })
        .catch(() => {
          setSlugCheck({ checking: false, available: true });
        });
    }, 280);
    return () => clearTimeout(timer);
  }, [orgForm.subdomain]);

  const handleOrgNameChange = (name: string) => {
    const next = { ...orgForm, name };
    if (!slugEditedManually) {
      const autoSlug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 26);
      next.subdomain = autoSlug;
    }
    setOrgForm(next);
  };

  const handleInstitutionTypeChange = (type: string) => {
    setOrgForm((prev) => ({ ...prev, institutionType: type }));
    const found = INSTITUTION_TYPES.find((t) => t.value === type);
    if (found) setSelectedPlanCode(found.presetPlan);
    setSettingsForm((prev) => ({
      ...prev,
      features: {
        ...prev.features,
        madrasaTrack: type === "madrasa_alia" || type === "madrasa_qawmi",
        coachingBatches: true,
      },
    }));
  };

  const generatePassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
    let pass = "";
    for (let i = 0; i < 12; i++) {
      pass += chars[Math.floor(Math.random() * chars.length)];
    }
    setAccountForm((prev) => ({
      ...prev,
      password: pass,
      confirmPassword: pass,
    }));
    setShowPass(true);
    toast.success("Generated strong SuperAdmin password");
  };

  const toggleFeature = (key: string) => {
    setSettingsForm((prev) => ({
      ...prev,
      features: {
        ...prev.features,
        [key]: !prev.features[key],
      },
    }));
  };

  const validateCurrentStep = (): boolean => {
    if (step === 1) {
      if (orgForm.name.trim().length < 3) {
        toast.error("Please enter your organization name (at least 3 characters)");
        return false;
      }
      if (orgForm.subdomain.trim().length < 3) {
        toast.error("Please choose a valid workspace subdomain");
        return false;
      }
      if (slugCheck.available === false) {
        toast.error(slugCheck.reason || "Subdomain is not available");
        return false;
      }
    }
    if (step === 2) {
      if (!accountForm.fullName.trim()) {
        toast.error("Please enter the SuperAdmin's full name");
        return false;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(accountForm.email.trim())) {
        toast.error("Please enter a valid login email address");
        return false;
      }
      if (accountForm.password.length < 8) {
        toast.error("Password must be at least 8 characters");
        return false;
      }
      if (accountForm.password !== accountForm.confirmPassword) {
        toast.error("Passwords do not match");
        return false;
      }
    }
    if (step === 3) {
      if (!selectedPlanCode) {
        toast.error("Please select a SaaS plan");
        return false;
      }
    }
    return true;
  };

  const goNext = () => {
    if (!validateCurrentStep()) return;
    setStep((s) => Math.min(5, s + 1));
  };

  const goBack = () => setStep((s) => Math.max(1, s - 1));

  const handleLaunchOrganization = async () => {
    if (requiresOtp && (!ownerPhone.trim() || otp.trim().length < 4)) {
      toast.error("Verify your mobile number with the SMS code first");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/public/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account: {
            fullName: accountForm.fullName.trim(),
            email: accountForm.email.trim().toLowerCase(),
            password: accountForm.password,
            ...(requiresOtp ? { phone: ownerPhone.trim(), otp: otp.trim() } : {}),
          },
          turnstileToken: turnstileToken || undefined,
          organization: {
            name: orgForm.name.trim(),
            shortName: orgForm.shortName.trim() || undefined,
            institutionType: orgForm.institutionType,
            subdomain: orgForm.subdomain.trim().toLowerCase(),
            eiin: orgForm.eiin.trim() || undefined,
            phone: orgForm.phone.trim() || undefined,
            address: orgForm.address.trim() || undefined,
          },
          planCode: selectedPlanCode,
          settings: settingsForm,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to create organization");
      }

      const slug = data.data.subdomain;
      if (typeof window !== "undefined") {
        localStorage.setItem("campusbaba_tenant_id", slug);
      }

      setLaunchedOrg({
        subdomain: slug,
        trialEndsAt: data.data.trialEndsAt,
        trialDays: data.data.trialDays ?? trialDays,
      });
      toast.success(`Organization '${orgForm.name}' created with ${trialDays}-day free trial!`);
    } catch (err: any) {
      toast.error(err.message || "Could not create organization");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnterDashboardNow = async () => {
    if (!launchedOrg) return;
    setAutoLoggingIn(true);
    try {
      localStorage.setItem("campusbaba_tenant_id", launchedOrg.subdomain);
      const result = await signIn("credentials", {
        email: accountForm.email.trim().toLowerCase(),
        password: accountForm.password,
        tenantId: launchedOrg.subdomain,
        redirect: false,
      });
      if (result?.ok) {
        toast.success("Signed in as Organization SuperAdmin!");
        router.push("/admin/dashboard");
        router.refresh();
      } else {
        router.push(`/login?tenant=${encodeURIComponent(launchedOrg.subdomain)}`);
      }
    } catch {
      router.push(`/login?tenant=${encodeURIComponent(launchedOrg.subdomain)}`);
    } finally {
      setAutoLoggingIn(false);
    }
  };

  const selectedPlan =
    plans.find((p) => p.code === selectedPlanCode) || {
      code: selectedPlanCode,
      name: "Campus Connect Plan",
      priceBdt: 0,
      perStudentFeeBdt: 15,
      maxStudents: -1,
      maxTeachers: 25,
    };

  const trialEndDatePreview = new Date(
    Date.now() + trialDays * 24 * 60 * 60 * 1000
  ).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-sky-50/40 to-blue-50 text-foreground">
      {/* Top Bar */}
      <header className="border-b border-border bg-white/90 backdrop-blur-md sticky top-0 z-20">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-700 to-sky-500 font-bold text-white shadow-sm">
              CB
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-foreground">CampusBaba SaaS</span>
                <Badge className="bg-success text-white hover:bg-success text-[10px]">
                  {trialDays}-Day Free Trial
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Self-Service Organization Onboarding Wizard
              </p>
            </div>
          </div>
          <Link
            href="/login"
            className="text-xs font-semibold text-primary hover:underline"
          >
            Already have an organization? Sign In &rarr;
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {/* Stepper Header */}
        <div className="mb-8 rounded-2xl border border-border bg-white p-4 shadow-sm sm:p-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const isActive = step === s.id && !launchedOrg;
              const isCompleted = step > s.id || Boolean(launchedOrg);
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={Boolean(launchedOrg) || s.id > step}
                  onClick={() => s.id < step && setStep(s.id)}
                  className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                    isActive
                      ? "border-primary bg-primary/80 ring-2 ring-primary/20"
                      : isCompleted
                      ? "border-success/30 bg-success/50 text-success"
                      : "border-border bg-muted/60 text-muted-foreground"
                  }`}
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                      isCompleted
                        ? "bg-success text-white"
                        : isActive
                        ? "bg-primary text-white"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {isCompleted ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Step {s.id}
                    </p>
                    <p className="truncate text-xs font-bold text-foreground">
                      {s.title}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {s.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Success Launch Screen */}
        {launchedOrg ? (
          <div className="rounded-2xl border border-success/30 bg-white p-8 shadow-lg">
            <div className="mx-auto max-w-2xl text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-success-bg text-success">
                <CheckCircle2 className="h-10 w-10" />
              </div>
              <Badge className="mb-2 bg-success text-white">
                {launchedOrg.trialDays}-Day Free Trial Activated
              </Badge>
              <h1 className="text-2xl font-bold text-foreground sm:text-3xl">
                {orgForm.name} is Live!
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Your isolated organization workspace, Master SuperAdmin account, and selected modules are ready. You have full access for{" "}
                <span className="font-semibold text-foreground">
                  {launchedOrg.trialDays} days (until{" "}
                  {new Date(launchedOrg.trialEndsAt).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                  )
                </span>
                . After the trial expires, you can renew directly from your{" "}
                <span className="font-semibold text-primary">
                  Billing &amp; Subscription
                </span>{" "}
                panel using bKash number, QR code, or Bank transfer.
              </p>

              <div className="mt-6 rounded-xl border border-border bg-muted p-5 text-left text-sm">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <span className="text-xs text-muted-foreground">Workspace Subdomain</span>
                    <p className="font-mono font-bold text-primary">
                      {launchedOrg.subdomain}.{baseDomain}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground">SuperAdmin Login ID</span>
                    <p className="font-mono font-semibold text-foreground">
                      {accountForm.email}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground">Role</span>
                    <p className="font-semibold text-warning">
                      Organization SuperAdmin (Master)
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground">Trial Valid Until</span>
                    <p className="font-semibold text-success">
                      {new Date(launchedOrg.trialEndsAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Button
                  onClick={handleEnterDashboardNow}
                  disabled={autoLoggingIn}
                  className="h-12 px-8 rounded-xl bg-gradient-to-r from-blue-700 to-sky-600 text-white font-semibold shadow-md"
                >
                  {autoLoggingIn ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Signing into Workspace...
                    </>
                  ) : (
                    <>
                      Enter My Organization Dashboard
                      <ChevronRight className="ml-2 h-4 w-4" />
                    </>
                  )}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(
                      `Workspace: ${launchedOrg.subdomain}\nLogin ID: ${accountForm.email}\nPassword: ${accountForm.password}`
                    );
                    toast.success("Credentials copied to clipboard");
                  }}
                  className="h-12 rounded-xl"
                >
                  <Copy className="mr-2 h-4 w-4" />
                  Copy Credentials
                </Button>
              </div>
            </div>
          </div>
        ) : (
          /* Step Content Card */
          <div className="rounded-2xl border border-border bg-white p-6 shadow-sm sm:p-8">
            {/* STEP 1: Create Organization */}
            {step === 1 && (
              <div className="space-y-6">
                <div>
                  <Badge variant="outline" className="mb-2 border-primary/30 bg-primary-soft text-primary">
                    Step 1 of 5 • Organization Identity
                  </Badge>
                  <h2 className="text-xl font-bold text-foreground">
                    Create Your Organization Workspace
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Set up your institution profile and claim your unique CampusBaba subdomain.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Label htmlFor="org-name">Organization / Institution Name *</Label>
                    <Input
                      id="org-name"
                      placeholder="e.g. Dhaka Ideal School & Coaching"
                      value={orgForm.name}
                      onChange={(e) => handleOrgNameChange(e.target.value)}
                      className="mt-1.5 h-11"
                    />
                  </div>

                  <div>
                    <Label htmlFor="inst-type">Institution Type *</Label>
                    <select
                      id="inst-type"
                      value={orgForm.institutionType}
                      onChange={(e) => handleInstitutionTypeChange(e.target.value)}
                      className="mt-1.5 flex h-11 w-full rounded-md border border-border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                    >
                      {INSTITUTION_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <Label htmlFor="subdomain">Workspace Subdomain *</Label>
                    <div className="mt-1.5 flex items-center rounded-md border border-border focus-within:ring-2 focus-within:ring-primary">
                      <Input
                        id="subdomain"
                        placeholder="dhakaideal"
                        value={orgForm.subdomain}
                        onChange={(e) => {
                          setSlugEditedManually(true);
                          setOrgForm({
                            ...orgForm,
                            subdomain: e.target.value
                              .toLowerCase()
                              .replace(/[^a-z0-9-]/g, ""),
                          });
                        }}
                        className="h-11 border-0 font-mono focus-visible:ring-0"
                      />
                      <span className="bg-muted px-3 py-2.5 text-xs font-mono text-muted-foreground border-l border-border">
                        .{baseDomain}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 text-xs">
                      {slugCheck.checking ? (
                        <span className="flex items-center gap-1 text-muted-foreground">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking availability...
                        </span>
                      ) : slugCheck.available === true ? (
                        <span className="flex items-center gap-1 font-medium text-success">
                          <CheckCircle2 className="h-3.5 w-3.5" /> {orgForm.subdomain}.{baseDomain} is available!
                        </span>
                      ) : slugCheck.available === false ? (
                        <span className="flex items-center gap-1 font-medium text-danger">
                          <AlertCircle className="h-3.5 w-3.5" /> {slugCheck.reason || "Subdomain unavailable"}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="org-phone">Official Contact Phone</Label>
                    <Input
                      id="org-phone"
                      placeholder="+880 17XX-XXXXXX"
                      value={orgForm.phone}
                      onChange={(e) => setOrgForm({ ...orgForm, phone: e.target.value })}
                      className="mt-1.5"
                    />
                  </div>

                  <div>
                    <Label htmlFor="org-eiin">EIIN / Registration Number (Optional)</Label>
                    <Input
                      id="org-eiin"
                      placeholder="e.g. 108234"
                      value={orgForm.eiin}
                      onChange={(e) => setOrgForm({ ...orgForm, eiin: e.target.value })}
                      className="mt-1.5"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <Label htmlFor="org-address">Campus Address</Label>
                    <Input
                      id="org-address"
                      placeholder="House / Road / Thana / District"
                      value={orgForm.address}
                      onChange={(e) => setOrgForm({ ...orgForm, address: e.target.value })}
                      className="mt-1.5"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: Master SuperAdmin Account */}
            {step === 2 && (
              <div className="space-y-6">
                <div>
                  <Badge variant="outline" className="mb-2 border-warning/30 bg-warning-bg text-warning">
                    Step 2 of 5 • Organization SuperAdmin (Master)
                  </Badge>
                  <h2 className="text-xl font-bold text-foreground">
                    Setup Master SuperAdmin Account
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    As the Organization SuperAdmin, you own this workspace, manage other admins, and can change any login ID or password anytime from the top-right Settings panel.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Label htmlFor="sa-name">Your Full Name *</Label>
                    <Input
                      id="sa-name"
                      placeholder="e.g. Prof. Milon Rahman"
                      value={accountForm.fullName}
                      onChange={(e) =>
                        setAccountForm({ ...accountForm, fullName: e.target.value })
                      }
                      className="mt-1.5 h-11"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <Label htmlFor="sa-email">Master Login ID (Email Address) *</Label>
                    <Input
                      id="sa-email"
                      type="email"
                      placeholder="owner@yourinstitution.com"
                      value={accountForm.email}
                      onChange={(e) =>
                        setAccountForm({ ...accountForm, email: e.target.value })
                      }
                      className="mt-1.5 h-11 font-mono"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <Label htmlFor="sa-pass">Password (min 8 chars) *</Label>
                      <button
                        type="button"
                        onClick={generatePassword}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        <Wand2 className="h-3.5 w-3.5" /> Auto-Generate
                      </button>
                    </div>
                    <div className="relative mt-1.5">
                      <Input
                        id="sa-pass"
                        type={showPass ? "text" : "password"}
                        placeholder="••••••••"
                        value={accountForm.password}
                        onChange={(e) =>
                          setAccountForm({ ...accountForm, password: e.target.value })
                        }
                        className="h-11 pr-10 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass(!showPass)}
                        className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
                      >
                        {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="sa-confirm">Confirm Password *</Label>
                    <Input
                      id="sa-confirm"
                      type={showPass ? "text" : "password"}
                      placeholder="••••••••"
                      value={accountForm.confirmPassword}
                      onChange={(e) =>
                        setAccountForm({ ...accountForm, confirmPassword: e.target.value })
                      }
                      className="mt-1.5 h-11 font-mono"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: Choose Plan & 1-Week Free Trial */}
            {step === 3 && (
              <div className="space-y-6">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <Badge variant="outline" className="mb-2 border-success/30 bg-success-bg text-success">
                      Step 3 of 5 • Plan &amp; {trialDays}-Day Free Trial
                    </Badge>
                    <h2 className="text-xl font-bold text-foreground">
                      Select Your Plan (Free for {trialDays} Days)
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Use all features free for 1 full week. No payment is required today — pay via bKash or Bank only when your trial expires.
                    </p>
                  </div>
                  <div className="rounded-xl border border-success/30 bg-success-bg px-4 py-2.5 text-right">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-success">
                      <Clock className="h-4 w-4" />
                      <span>Due Today: ৳0 BDT</span>
                    </div>
                    <p className="text-[11px] text-success">
                      Trial valid until {trialEndDatePreview}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {(plans.length > 0
                    ? plans
                    : [
                        {
                          code: "individual_tutor",
                          name: "Individual Tutor Plan",
                          priceBdt: 0,
                          perStudentFeeBdt: 15,
                          maxStudents: -1,
                          maxTeachers: 1,
                        },
                        {
                          code: "sme_coaching",
                          name: "SME Plan (Coaching Centers)",
                          priceBdt: 0,
                          perStudentFeeBdt: 15,
                          maxStudents: -1,
                          maxTeachers: 10,
                        },
                        {
                          code: "campus_connect",
                          name: "Campus Connect (Schools & Colleges)",
                          priceBdt: 0,
                          perStudentFeeBdt: 15,
                          maxStudents: -1,
                          maxTeachers: 25,
                        },
                        {
                          code: "enterprise",
                          name: "Enterprise Institution",
                          priceBdt: 5000,
                          perStudentFeeBdt: 15,
                          maxStudents: -1,
                          maxTeachers: 100,
                        },
                      ]
                  ).map((plan) => {
                    const active = selectedPlanCode === plan.code;
                    return (
                      <div
                        key={plan.code}
                        onClick={() => setSelectedPlanCode(plan.code)}
                        className={`cursor-pointer rounded-2xl border p-5 transition ${
                          active
                            ? "border-primary bg-primary/50 ring-2 ring-primary/20"
                            : "border-border hover:border-border"
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <div>
                            <h3 className="font-bold text-foreground">{plan.name}</h3>
                            <p className="text-xs font-mono text-muted-foreground">{plan.code}</p>
                          </div>
                          <Badge
                            className={
                              active
                                ? "bg-primary text-white"
                                : "bg-muted text-foreground"
                            }
                          >
                            {active ? "Selected" : "Choose"}
                          </Badge>
                        </div>

                        <div className="mt-4 flex items-baseline gap-2">
                          <span className="text-2xl font-extrabold text-foreground">
                            {plan.priceBdt > 0
                              ? `৳${plan.priceBdt.toLocaleString()}/mo`
                              : `৳${plan.perStudentFeeBdt}/student`}
                          </span>
                          <span className="text-xs font-semibold text-success">
                            • First {trialDays} days FREE
                          </span>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
                          <span className="rounded-md bg-white px-2.5 py-1 border border-border">
                            Students:{" "}
                            <strong>
                              {plan.maxStudents === -1 ? "Unlimited" : plan.maxStudents}
                            </strong>
                          </span>
                          <span className="rounded-md bg-white px-2.5 py-1 border border-border">
                            Teachers:{" "}
                            <strong>
                              {plan.maxTeachers === -1 ? "Unlimited" : plan.maxTeachers}
                            </strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 4: Configure All Settings & Modules */}
            {step === 4 && (
              <div className="space-y-6">
                <div>
                  <Badge variant="outline" className="mb-2 border-primary/30 bg-primary-soft text-primary">
                    Step 4 of 5 • Configure All Settings &amp; Modules
                  </Badge>
                  <h2 className="text-xl font-bold text-foreground">
                    Customize Modules, Grading &amp; Academic Preferences
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Enable the exact features your institution needs. You can toggle these later anytime.
                  </p>
                </div>

                {/* Academic Settings Row */}
                <div className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-muted p-4 sm:grid-cols-3">
                  <div>
                    <Label>Grading System</Label>
                    <select
                      value={settingsForm.gradingScheme}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          gradingScheme: e.target.value as "gpa5" | "percentage",
                        })
                      }
                      className="mt-1.5 flex h-10 w-full rounded-md border border-border bg-white px-3 text-sm"
                    >
                      <option value="gpa5">NCTB Standard 5.00 GPA</option>
                      <option value="percentage">Percentage Marks (100%)</option>
                    </select>
                  </div>

                  <div>
                    <Label>Default Portal Language</Label>
                    <select
                      value={settingsForm.language}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          language: e.target.value as "en" | "bn",
                        })
                      }
                      className="mt-1.5 flex h-10 w-full rounded-md border border-border bg-white px-3 text-sm"
                    >
                      <option value="en">English (Default)</option>
                      <option value="bn">বাংলা (Bangla)</option>
                    </select>
                  </div>

                  <div>
                    <Label>Weekly Holidays</Label>
                    <select
                      value={settingsForm.weekendDays.join(",")}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          weekendDays: e.target.value.split(","),
                        })
                      }
                      className="mt-1.5 flex h-10 w-full rounded-md border border-border bg-white px-3 text-sm"
                    >
                      <option value="friday,saturday">Friday &amp; Saturday</option>
                      <option value="friday">Friday Only</option>
                    </select>
                  </div>
                </div>

                {/* Feature Module Checkboxes */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {MODULE_OPTIONS.map((mod) => {
                    const enabled = Boolean(settingsForm.features[mod.key]);
                    return (
                      <div
                        key={mod.key}
                        onClick={() => toggleFeature(mod.key)}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                          enabled
                            ? "border-primary bg-primary/40"
                            : "border-border bg-white hover:bg-muted"
                        }`}
                      >
                        <div
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded ${
                            enabled
                              ? "bg-primary text-white"
                              : "border border-border bg-white"
                          }`}
                        >
                          {enabled && <Check className="h-3.5 w-3.5" />}
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-foreground">
                            {mod.label}
                          </p>
                          <p className="text-xs text-muted-foreground">{mod.desc}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 5: Review & Launch */}
            {step === 5 && (
              <div className="space-y-6">
                <div>
                  <Badge variant="outline" className="mb-2 border-success/30 bg-success-bg text-success">
                    Step 5 of 5 • Ready to Launch
                  </Badge>
                  <h2 className="text-xl font-bold text-foreground">
                    Review Your Setup &amp; Start {trialDays}-Day Free Trial
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Verify your details below. Your workspace will be provisioned immediately in PostgreSQL RLS.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-border bg-muted p-4 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Organization &amp; Workspace
                    </h3>
                    <p className="text-base font-bold text-foreground">{orgForm.name}</p>
                    <p className="text-xs font-mono text-primary">
                      https://{orgForm.subdomain}.{baseDomain}
                    </p>
                    <p className="text-xs text-muted-foreground capitalize">
                      Type: {orgForm.institutionType.replace(/_/g, " ")}
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-muted p-4 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Master SuperAdmin
                    </h3>
                    <p className="text-base font-bold text-foreground">
                      {accountForm.fullName}
                    </p>
                    <p className="text-xs font-mono text-foreground">
                      Login ID: {accountForm.email}
                    </p>
                    <p className="text-xs text-warning font-semibold">
                      Full Master Admin &amp; Settings Control
                    </p>
                  </div>

                  <div className="rounded-xl border border-success/30 bg-success/70 p-4 space-y-2 sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-success">
                          Trial &amp; Billing Lifecycle
                        </h3>
                        <p className="text-sm font-bold text-foreground">
                          {selectedPlan.name} — {trialDays}-Day Free Trial (Ends {trialEndDatePreview})
                        </p>
                      </div>
                      <Badge className="bg-success text-white">
                        ৳0 Due Today
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Enjoy unrestricted access for 1 week. Once the 7-day trial expires, you can pay using our official{" "}
                      <strong>bKash Number / QR Code</strong> or <strong>Bank Transfer</strong> directly inside your{" "}
                      <strong>Billing &amp; Subscription</strong> panel.
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-border p-4 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Verification</h3>
                  {requiresOtp && (
                    <div className="grid gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
                      <div className="grid gap-1">
                        <Label htmlFor="owner-phone">Your mobile number</Label>
                        <Input id="owner-phone" value={ownerPhone} onChange={(e) => setOwnerPhone(e.target.value)} placeholder="01XXXXXXXXX" />
                      </div>
                      <Button type="button" variant="outline" onClick={sendOtp} disabled={sendingOtp || !ownerPhone.trim()}>
                        {otpSent ? "Resend code" : "Send code"}
                      </Button>
                      <div className="grid gap-1">
                        <Label htmlFor="owner-otp">SMS code</Label>
                        <Input id="owner-otp" value={otp} onChange={(e) => setOtp(e.target.value)} inputMode="numeric" maxLength={6} placeholder="6-digit code" />
                      </div>
                    </div>
                  )}
                  <Turnstile onToken={setTurnstileToken} />
                  {!requiresOtp && <p className="text-xs text-muted-foreground">We may ask you to confirm you are human before the workspace is created.</p>}
                </div>
              </div>
            )}

            {/* Footer Navigation Buttons */}
            <div className="mt-8 flex items-center justify-between border-t border-border pt-5">
              {step > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={goBack}
                  disabled={submitting}
                  className="h-11 px-5 rounded-xl"
                >
                  <ChevronLeft className="mr-1.5 h-4 w-4" />
                  Previous Step
                </Button>
              ) : (
                <div />
              )}

              {step < 5 ? (
                <Button
                  type="button"
                  onClick={goNext}
                  className="h-11 px-6 rounded-xl bg-primary text-white hover:bg-primary"
                >
                  Continue to Step {step + 1}
                  <ChevronRight className="ml-1.5 h-4 w-4" />
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={handleLaunchOrganization}
                  disabled={submitting}
                  className="h-12 px-8 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold shadow-md hover:from-emerald-700 hover:to-teal-700"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Provisioning Workspace...
                    </>
                  ) : (
                    <>
                      <Sparkles className="mr-2 h-4 w-4" />
                      Create Organization &amp; Start {trialDays}-Day Trial
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
