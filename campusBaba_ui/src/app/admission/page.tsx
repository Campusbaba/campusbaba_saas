"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Turnstile } from "@/components/reusable/Turnstile";
import { DEFAULT_API_URL, extractTenantSubdomain } from "@/lib/tenantHost";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL;

/** Institution slug from ?school= or the subdomain (school.campusbaba.com). */
function useSlug() {
  const params = useSearchParams();
  const [slug, setSlug] = useState(params.get("school") || "");
  useEffect(() => {
    if (slug) return;
    const sub = extractTenantSubdomain(window.location.hostname);
    if (sub) setSlug(sub);
  }, [slug]);
  return slug;
}

function AdmissionForm() {
  const slug = useSlug();
  const [info, setInfo] = useState<{ institution: { name: string }; classLevels: { id: string; name: string }[]; batches: { id: string; name: string }[] } | null>(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ studentName: "", guardianName: "", phone: "", email: "", classLevelId: "", batchId: "", previousInstitution: "", message: "" });
  const [token, setToken] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!slug) return;
    fetch(`${API_BASE}/public/admissions/${encodeURIComponent(slug)}`)
      .then((r) => r.json())
      .then((d) => (d.success ? setInfo(d.data) : setError(d.message)))
      .catch(() => setError("Could not load the admission form"));
  }, [slug]);

  const set = (k: keyof typeof form, v: string) => setForm((p) => ({ ...p, [k]: v }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = Object.fromEntries(Object.entries({ ...form, turnstileToken: token }).filter(([, v]) => v !== ""));
      const r = await fetch(`${API_BASE}/public/admissions/${encodeURIComponent(slug)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok || !d.success) throw new Error(d.message || "Submission failed");
      setDone(d.data.reference);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!slug) return <p className="text-sm text-muted-foreground">Open this page from your institution&apos;s address (or add ?school=your-institution).</p>;
  if (error && !info) return <p className="text-sm text-danger">{error}</p>;
  if (!info) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (done)
    return (
      <div className="space-y-2 text-center">
        <h2 className="text-lg font-semibold">Thank you!</h2>
        <p className="text-sm text-muted-foreground">
          {info.institution.name} has received your enquiry. Reference: <strong>{done}</strong>. The admission office will call you soon.
        </p>
      </div>
    );

  return (
    <form onSubmit={submit} className="space-y-3">
      <h1 className="text-xl font-bold">{info.institution.name}</h1>
      <p className="text-sm text-muted-foreground">Admission enquiry</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1">
          <Label>Student&apos;s name *</Label>
          <Input required value={form.studentName} onChange={(e) => set("studentName", e.target.value)} />
        </div>
        <div className="grid gap-1">
          <Label>Guardian&apos;s name *</Label>
          <Input required value={form.guardianName} onChange={(e) => set("guardianName", e.target.value)} />
        </div>
        <div className="grid gap-1">
          <Label>Mobile number *</Label>
          <Input required value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="01XXXXXXXXX" />
        </div>
        <div className="grid gap-1">
          <Label>Email</Label>
          <Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
        </div>
        {info.classLevels.length > 0 && (
          <div className="grid gap-1">
            <Label>Class</Label>
            <select className="h-9 rounded-md border bg-background px-2 text-sm" value={form.classLevelId} onChange={(e) => set("classLevelId", e.target.value)}>
              <option value="">—</option>
              {info.classLevels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {info.batches.length > 0 && (
          <div className="grid gap-1">
            <Label>Batch / course</Label>
            <select className="h-9 rounded-md border bg-background px-2 text-sm" value={form.batchId} onChange={(e) => set("batchId", e.target.value)}>
              <option value="">—</option>
              {info.batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <div className="grid gap-1">
        <Label>Previous school</Label>
        <Input value={form.previousInstitution} onChange={(e) => set("previousInstitution", e.target.value)} />
      </div>
      <div className="grid gap-1">
        <Label>Message</Label>
        <Textarea value={form.message} onChange={(e) => set("message", e.target.value)} rows={3} />
      </div>
      <Turnstile onToken={setToken} />
      {error && <p className="text-sm text-danger">{error}</p>}
      <Button type="submit" disabled={busy} className="w-full">
        Submit enquiry
      </Button>
    </form>
  );
}

export default function AdmissionPage() {
  return (
    <main className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-xl border bg-white p-6 shadow-sm">
        <Suspense fallback={<p className="text-sm">Loading…</p>}>
          <AdmissionForm />
        </Suspense>
      </div>
    </main>
  );
}
