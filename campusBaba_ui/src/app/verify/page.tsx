"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api/v1";

function Result() {
  const token = useSearchParams().get("code") || "";
  const [state, setState] = useState<{ loading: boolean; valid?: boolean; data?: any; message?: string }>({ loading: true });
  useEffect(() => {
    if (!token) return setState({ loading: false, message: "No verification code in the link." });
    fetch(`${API_BASE}/public/verify/${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((d) => setState({ loading: false, valid: d.valid, data: d.data, message: d.message }))
      .catch(() => setState({ loading: false, message: "Could not reach the verification service." }));
  }, [token]);
  if (state.loading) return <p className="text-sm">Checking…</p>;
  if (!state.data) return <p className="text-sm text-red-600">{state.message || "Not found"}</p>;
  const d = state.data;
  return (
    <div className="space-y-2">
      <div className={`text-lg font-semibold ${state.valid ? "text-emerald-700" : "text-red-700"}`}>{state.valid ? "✓ Genuine document" : "✗ This document has been revoked"}</div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-slate-500">Institution</dt>
        <dd>{d.institution}</dd>
        <dt className="text-slate-500">Document</dt>
        <dd className="capitalize">{String(d.kind).replace(/_/g, " ")}</dd>
        <dt className="text-slate-500">Serial</dt>
        <dd className="font-mono">{d.serialNo}</dd>
        <dt className="text-slate-500">Student</dt>
        <dd>{d.studentName}</dd>
        <dt className="text-slate-500">Issued</dt>
        <dd>{d.issuedAt}</dd>
      </dl>
    </div>
  );
}

/** Public certificate verification (QR code target): /verify?code=<token>. */
export default function VerifyPage() {
  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-xl border bg-white p-6 shadow-sm">
        <h1 className="text-base font-semibold mb-3">CampusBaba document verification</h1>
        <Suspense fallback={<p className="text-sm">Loading…</p>}>
          <Result />
        </Suspense>
      </div>
    </main>
  );
}
