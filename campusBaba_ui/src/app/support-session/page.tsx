"use client";

import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";

/**
 * Landing page for RMS support sessions: /support-session#tenant=<slug>&token=<jwt>
 * The token travels in the URL fragment, which browsers never send to servers or proxies.
 */
export default function SupportSessionPage() {
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const token = params.get("token") || "";
    const tenantId = params.get("tenant") || "";
    history.replaceState(null, "", window.location.pathname); // drop the token from the address bar
    if (!token || !tenantId) {
      setError("This support link is incomplete.");
      return;
    }
    localStorage.setItem("campusbaba_tenant_id", tenantId);
    signIn("support-session", { token, tenantId, redirect: false }).then((r) => {
      if (r?.error) setError(r.error);
      else window.location.href = "/admin/dashboard";
    });
  }, []);

  return (
    <main className="min-h-screen flex items-center justify-center p-6 text-sm">
      {error ? (
        <div role="alert" className="max-w-md rounded-lg border border-danger/30 bg-danger-bg p-4 text-danger">
          {error}
        </div>
      ) : (
        <p className="text-muted-foreground">Starting support session…</p>
      )}
    </main>
  );
}
