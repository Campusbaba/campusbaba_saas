"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import {
  ArrowRight, BadgeCheck, Building2, CalendarCheck, Check, Clipboard, CreditCard, Eye, EyeOff, GraduationCap,
  Loader2, MessageSquare, ShieldCheck, Sparkles, TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/lib/toast";
import api from "@/lib/axios";
import schoolImage from "../../../public/images/school-bg.jpg";

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
const DEMO_USERS = [
  { role: "Owner", email: "superadmin@demo.campusbaba.com" },
  { role: "Admin", email: "admin@demo.campusbaba.com" },
  { role: "Teacher", email: "teacher@demo.campusbaba.com" },
  { role: "Parent", email: "parent@demo.campusbaba.com" },
  { role: "Student", email: "student@demo.campusbaba.com" },
];
const FEATURES = [
  { icon: CreditCard, title: "Fees, receipts & online payment", text: "Monthly invoices, bKash and card payment, dues and reminders." },
  { icon: CalendarCheck, title: "Attendance with guardian SMS", text: "Mark in seconds; absent alerts go out automatically." },
  { icon: GraduationCap, title: "Exams, results & certificates", text: "GPA 5.00 results, testimonials and verifiable TCs." },
  { icon: TrendingUp, title: "Live finance analytics", text: "Collections, expenses, dues aging and next month's forecast." },
];

interface TenantInfo {
  name: string;
  institutionType?: string;
  subscriptionStatus?: string;
}

export default function LoginPage() {
  const router = useRouter();
  const [tenantId, setTenantId] = useState(process.env.NEXT_PUBLIC_TENANT_ID || "demo");
  const [lockedTenant, setLockedTenant] = useState(false);
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [tenantState, setTenantState] = useState<"idle" | "checking" | "found" | "missing">("idle");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlTenant = (params.get("tenant") || "").toLowerCase();
    const hostParts = window.location.hostname.split(".");
    const hostSub = hostParts.length >= 3 && hostParts[0] !== "www" ? hostParts[0].toLowerCase() : "";
    const saved = (localStorage.getItem("campusbaba_tenant_id") || "").toLowerCase();
    const chosen = [hostSub, urlTenant, saved, process.env.NEXT_PUBLIC_TENANT_ID || "demo"].find((v) => v && SLUG_RE.test(v)) || "demo";
    setTenantId(chosen);
    setLockedTenant(!!hostSub && SLUG_RE.test(hostSub));
  }, []);

  // Show the institution's name for the workspace being signed into.
  useEffect(() => {
    const slug = tenantId.trim();
    if (!SLUG_RE.test(slug)) {
      setTenant(null);
      setTenantState("idle");
      return;
    }
    setTenantState("checking");
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await api.get(`/public/tenant/${encodeURIComponent(slug)}`, { signal: ctl.signal });
        setTenant(res.data?.data || null);
        setTenantState(res.data?.data ? "found" : "missing");
      } catch (e) {
        if ((e as { name?: string })?.name === "CanceledError") return;
        setTenant(null);
        setTenantState("missing");
      }
    }, 350);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [tenantId]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = tenantId.trim().toLowerCase();
    if (!SLUG_RE.test(slug)) {
      toast.error("Enter a valid workspace name, e.g. dhakamodel");
      return;
    }
    setIsLoading(true);
    localStorage.setItem("campusbaba_tenant_id", slug);
    try {
      const result = await signIn("credentials", { email: email.trim(), password, tenantId: slug, redirect: false });
      if (result?.error) {
        toast.error(result.error === "CredentialsSignin" ? "Wrong email or password" : result.error);
      } else if (result?.ok) {
        router.push("/");
        router.refresh();
      }
    } catch (err) {
      toast.error((err as Error).message || "Sign-in failed. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const copy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <div className="min-h-screen w-full bg-background">
      <div className="grid min-h-screen lg:grid-cols-[1fr_1.05fr]">
        {/* Form */}
        <section className="flex flex-col px-5 py-8 sm:px-10 lg:px-16">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <GraduationCap className="size-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight">CampusBaba</span>
          </Link>

          <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
            <div className="mb-8">
              <h1 className="text-3xl font-semibold tracking-tight">Welcome back</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {tenantState === "found" && tenant ? (
                  <>Sign in to <span className="font-medium text-foreground">{tenant.name}</span></>
                ) : (
                  "Sign in to your institution's workspace"
                )}
              </p>
            </div>

            <form onSubmit={handleLogin} className="grid gap-5" noValidate={false}>
              <div className="grid gap-1.5">
                <Label htmlFor="tenantId" className="text-sm">Workspace</Label>
                <div className="relative">
                  <Building2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="tenantId"
                    autoComplete="organization"
                    placeholder="yourschool"
                    className="h-11 pl-9 pr-36 font-mono text-sm"
                    value={tenantId}
                    onChange={(e) => setTenantId(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 41))}
                    required
                    disabled={isLoading || lockedTenant}
                    aria-describedby="tenant-hint"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">.campusbaba.com</span>
                </div>
                <p id="tenant-hint" className="flex min-h-4 items-center gap-1.5 text-xs">
                  {tenantState === "checking" && <><Loader2 className="size-3 animate-spin text-muted-foreground" /><span className="text-muted-foreground">Checking workspace…</span></>}
                  {tenantState === "found" && tenant && <><BadgeCheck className="size-3.5 text-success" /><span className="text-success">{tenant.name}</span></>}
                  {tenantState === "missing" && <span className="text-danger">No institution uses this workspace name.</span>}
                </p>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="email" className="text-sm">Email</Label>
                <Input id="email" type="email" autoComplete="username" placeholder="you@school.edu.bd" className="h-11" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={isLoading} maxLength={254} />
              </div>

              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password" className="text-sm">Password</Label>
                  <Link href="/forgot-password" className="text-xs font-medium text-primary hover:underline">Forgot password?</Link>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    className="h-11 pr-11"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyUp={(e) => setCapsLock(e.getModifierState?.("CapsLock") ?? false)}
                    required
                    disabled={isLoading}
                    maxLength={128}
                  />
                  <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer" aria-label={showPassword ? "Hide password" : "Show password"}>
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                {capsLock && <p className="text-xs text-warning">Caps Lock is on.</p>}
              </div>

              <Button type="submit" className="h-11 w-full text-sm font-semibold" disabled={isLoading}>
                {isLoading ? <><Loader2 className="size-4 animate-spin" /> Signing in…</> : <>Sign in <ArrowRight className="size-4" /></>}
              </Button>

              <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
                <ShieldCheck className="size-3.5" /> Protected connection · your data stays in your institution&apos;s workspace
              </p>
            </form>

            <div className="mt-8 rounded-xl border bg-primary-soft/60 p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"><Sparkles className="size-4" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">New to CampusBaba?</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Set up your school, madrasa or coaching centre in minutes. Free for 7 days, no card needed.</p>
                </div>
                <Button asChild size="sm" variant="outline" className="shrink-0">
                  <Link href="/onboarding">Start free</Link>
                </Button>
              </div>
            </div>

            {process.env.NEXT_PUBLIC_SHOW_DEMO_CREDENTIALS === "true" && (
              <div className="mt-6 rounded-xl border border-dashed p-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Demo accounts · password <span className="font-mono normal-case">password123</span></p>
                <ul className="divide-y text-xs">
                  {DEMO_USERS.map((u) => (
                    <li key={u.role} className="flex items-center gap-2 py-1.5">
                      <span className="w-16 font-medium">{u.role}</span>
                      <button type="button" className="flex-1 truncate text-left font-mono text-muted-foreground hover:text-foreground cursor-pointer" onClick={() => { setEmail(u.email); setPassword("password123"); setTenantId("demo"); }}>
                        {u.email}
                      </button>
                      <button type="button" onClick={() => copy(u.role, u.email)} className="rounded p-1 text-muted-foreground hover:bg-muted cursor-pointer" aria-label={`Copy ${u.role} email`}>
                        {copied === u.role ? <Check className="size-3.5 text-success" /> : <Clipboard className="size-3.5" />}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <p className="text-center text-xs text-muted-foreground lg:text-left">© {new Date().getFullYear()} CampusBaba · Made for institutions in Bangladesh</p>
        </section>

        {/* Brand panel */}
        <aside className="relative hidden overflow-hidden lg:block">
          <Image src={schoolImage} alt="" fill priority className="object-cover" sizes="50vw" />
          <div className="absolute inset-0 bg-[linear-gradient(140deg,oklch(0.32_0.16_277/0.96),oklch(0.22_0.08_272/0.94)_55%,oklch(0.18_0.05_272/0.97))]" />
          <div className="absolute -right-24 -top-24 size-96 rounded-full bg-[oklch(0.6_0.2_277/0.35)] blur-3xl" />
          <div className="absolute -bottom-32 left-10 size-96 rounded-full bg-[oklch(0.7_0.14_175/0.2)] blur-3xl" />

          <div className="relative flex h-full flex-col justify-between p-12 text-white xl:p-16">
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-white/80 backdrop-blur">
              <span className="size-1.5 rounded-full bg-emerald-400" /> Schools · Colleges · Madrasas · Coaching centres
            </div>

            <div className="max-w-xl">
              <h2 className="text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">Run your whole campus from one calm dashboard.</h2>
              <p className="mt-4 text-base text-white/70">Admissions to results, fees to payroll. Built for Bangladesh, in English and বাংলা.</p>

              <div className="mt-10 grid gap-4 sm:grid-cols-2">
                {FEATURES.map((f) => (
                  <div key={f.title} className="rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm">
                    <span className="grid size-9 place-items-center rounded-lg bg-white/10"><f.icon className="size-4.5" /></span>
                    <p className="mt-3 text-sm font-semibold">{f.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-white/60">{f.text}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-6 text-xs text-white/60">
              <span className="flex items-center gap-1.5"><ShieldCheck className="size-4" /> Each institution&apos;s data kept separate</span>
              <span className="flex items-center gap-1.5"><MessageSquare className="size-4" /> SMS to guardians</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
