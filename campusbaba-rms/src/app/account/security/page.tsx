"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { KeyRound, ShieldCheck, ArrowLeft } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  getMe,
  changeMyPassword,
  beginMfaEnrollment,
  confirmMfaEnrollment,
  logoutSuperAdmin,
  type PlatformSession,
} from "@/lib/api";

/**
 * Own-account security: forced password change and TOTP enrolment. Reachable from restricted
 * sessions (the API only allows /me, /me/password and /mfa/* until these steps are done).
 */
export default function AccountSecurityPage() {
  const router = useRouter();
  const [session, setSession] = useState<(PlatformSession & { mustChangePassword: boolean }) | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [enrollment, setEnrollment] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState("");

  const load = () =>
    getMe()
      .then((r) => setSession(r.data))
      .catch(() => router.push("/"));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fail = (e: any) => setMsg({ kind: "err", text: e?.response?.data?.message || "Something went wrong" });

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (newPassword !== confirmPassword) return setMsg({ kind: "err", text: "The new passwords do not match" });
    setBusy(true);
    try {
      await changeMyPassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMsg({ kind: "ok", text: "Password changed." });
      await load();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const startMfa = async () => {
    setMsg(null);
    setBusy(true);
    try {
      const r = await beginMfaEnrollment();
      setEnrollment(r.data);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const verifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await confirmMfaEnrollment(code);
      setEnrollment(null);
      setCode("");
      setMsg({ kind: "ok", text: "Two-factor authentication is on." });
      await load();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  if (!session) return null;
  const restricted = session.restricted;

  return (
    <div className="min-h-screen bg-background text-foreground p-6">
      <div className="max-w-xl mx-auto space-y-4">
        <div className="flex items-center justify-between">
          {restricted ? (
            <span className="text-xs text-muted-foreground">Finish these steps to continue</span>
          ) : (
            <Link href="/dashboard" className="text-xs inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to console
            </Link>
          )}
          <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => logoutSuperAdmin().finally(() => router.push("/"))}>
            Sign out
          </Button>
        </div>

        <div>
          <h1 className="text-lg font-semibold">Account security</h1>
          <p className="text-xs text-muted-foreground">
            {session.admin.email} · <Badge variant="outline" className="text-[10px] font-mono">{session.admin.role}</Badge>
          </p>
        </div>

        {msg && (
          <div
            role="status"
            className={`rounded-md border px-3 py-2 text-xs ${
              msg.kind === "ok" ? "border-border bg-secondary" : "border-destructive/40 bg-destructive/10 text-destructive"
            }`}
          >
            {msg.text}
          </div>
        )}

        <Card className="shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <KeyRound className="h-4 w-4" /> Password
              {restricted === "password_change" && <Badge variant="destructive" className="text-[10px]">Required</Badge>}
            </CardTitle>
            <CardDescription className="text-xs">
              At least 12 characters, mixing three of: lowercase, uppercase, numbers, symbols. Changing it signs out your other sessions.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submitPassword} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="cur" className="text-xs">Current password</Label>
                <Input id="cur" type="password" autoComplete="current-password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="h-9 text-xs" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new" className="text-xs">New password</Label>
                <Input id="new" type="password" autoComplete="new-password" required minLength={12} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="h-9 text-xs" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirm" className="text-xs">Confirm new password</Label>
                <Input id="confirm" type="password" autoComplete="new-password" required minLength={12} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="h-9 text-xs" />
              </div>
              <Button type="submit" disabled={busy} className="h-9 text-xs">Change password</Button>
            </form>
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <ShieldCheck className="h-4 w-4" /> Two-factor authentication
              {session.admin.mfaEnabled ? (
                <Badge variant="outline" className="text-[10px]">On</Badge>
              ) : restricted === "mfa_enrollment" ? (
                <Badge variant="destructive" className="text-[10px]">Required</Badge>
              ) : (
                <Badge variant="outline" className="text-[10px]">Off</Badge>
              )}
            </CardTitle>
            <CardDescription className="text-xs">
              Use an authenticator app (Google Authenticator, Microsoft Authenticator, Authy, 1Password).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {session.admin.mfaEnabled ? (
              <p className="text-xs text-muted-foreground">You will be asked for a 6-digit code each time you sign in.</p>
            ) : restricted === "password_change" ? (
              <p className="text-xs text-muted-foreground">Change your password first.</p>
            ) : !enrollment ? (
              <Button onClick={startMfa} disabled={busy} className="h-9 text-xs">Set up authenticator</Button>
            ) : (
              <form onSubmit={verifyMfa} className="space-y-3">
                <div className="text-xs space-y-1">
                  <p>1. In your authenticator app, add an account using this setup key:</p>
                  <code className="block break-all rounded bg-secondary px-2 py-1.5 font-mono text-[12px] tracking-wider select-all">
                    {enrollment.secret}
                  </code>
                  <p className="text-muted-foreground">
                    Or open the <a className="underline" href={enrollment.otpauthUrl}>setup link</a> on a phone with an authenticator installed.
                  </p>
                  <p>2. Enter the 6-digit code it shows:</p>
                </div>
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  className="h-9 text-xs font-mono tracking-[0.3em] max-w-[160px]"
                  placeholder="123456"
                />
                <Button type="submit" disabled={busy || code.length !== 6} className="h-9 text-xs">Verify and turn on</Button>
              </form>
            )}
          </CardContent>
        </Card>

        {!restricted && session.admin.mfaEnabled && (
          <Button onClick={() => router.push("/dashboard")} className="h-9 text-xs">Continue to console</Button>
        )}
        {!restricted && !session.admin.mfaEnabled && (
          <Button variant="outline" onClick={() => router.push("/dashboard")} className="h-9 text-xs">Continue to console</Button>
        )}
      </div>
    </div>
  );
}
