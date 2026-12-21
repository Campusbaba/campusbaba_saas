"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api/v1";

function currentTenant(): string {
  const params = new URLSearchParams(window.location.search);
  const hostParts = window.location.hostname.split(".");
  const hostSub = hostParts.length >= 3 && hostParts[0] !== "www" ? hostParts[0] : "";
  return (
    params.get("tenant") ||
    hostSub ||
    localStorage.getItem("campusbaba_tenant_id") ||
    process.env.NEXT_PUBLIC_TENANT_ID ||
    ""
  )
    .trim()
    .toLowerCase();
}

async function post(path: string, tenantId: string, body: unknown) {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.message || "Request failed");
  return data;
}

/** Self-service password reset: request a 6-digit code (SMS/email), then set a new password. */
export default function ForgotPasswordPage() {
  const [tenantId, setTenantId] = useState("");
  const [step, setStep] = useState<"request" | "reset" | "done">("request");
  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => setTenantId(currentTenant()), []);

  const requestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await post("/auth/forgot-password", tenantId, { identifier });
      setMessage(r.message);
      setStep("reset");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (password !== confirm) return setError("The passwords do not match");
    setBusy(true);
    try {
      await post("/auth/reset-password", tenantId, { identifier, code, newPassword: password });
      setStep("done");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-white p-6 shadow-sm">
        <h1 className="text-lg font-semibold text-foreground">Reset your password</h1>
        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-danger/30 bg-danger-bg px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        {step === "request" && (
          <form onSubmit={requestCode} className="mt-4 space-y-3">
            <p className="text-xs text-muted-foreground">
              Enter the email or mobile number on your account. We will send you a 6-digit code.
            </p>
            {!tenantId && (
              <div>
                <Label htmlFor="tenant">Institution ID</Label>
                <Input id="tenant" required value={tenantId} onChange={(e) => setTenantId(e.target.value.toLowerCase())} placeholder="e.g. dhakamodel" />
              </div>
            )}
            <div>
              <Label htmlFor="identifier">Email or mobile number</Label>
              <Input id="identifier" required autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="you@example.com or 01XXXXXXXXX" />
            </div>
            <Button type="submit" disabled={busy} className="w-full">{busy ? "Sending…" : "Send code"}</Button>
          </form>
        )}

        {step === "reset" && (
          <form onSubmit={reset} className="mt-4 space-y-3">
            <p className="text-xs text-muted-foreground">{message}</p>
            <div>
              <Label htmlFor="code">6-digit code</Label>
              <Input id="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            </div>
            <div>
              <Label htmlFor="pw">New password</Label>
              <Input id="pw" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <p className="mt-1 text-[11px] text-muted-foreground">At least 8 characters with letters and numbers.</p>
            </div>
            <div>
              <Label htmlFor="pw2">Confirm new password</Label>
              <Input id="pw2" type="password" required minLength={8} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </div>
            <Button type="submit" disabled={busy || code.length !== 6} className="w-full">{busy ? "Saving…" : "Set new password"}</Button>
            <button type="button" className="w-full text-xs text-muted-foreground underline" onClick={() => setStep("request")}>
              Send a new code
            </button>
          </form>
        )}

        {step === "done" && (
          <div className="mt-4 space-y-3 text-sm text-foreground">
            <p>Your password has been updated and your other sessions were signed out.</p>
            <Link href="/login" className="inline-block text-primary underline">Back to sign in</Link>
          </div>
        )}

        {step !== "done" && (
          <p className="mt-4 text-center text-xs">
            <Link href="/login" className="text-muted-foreground hover:underline">Back to sign in</Link>
          </p>
        )}
      </div>
    </main>
  );
}
