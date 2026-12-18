"use client";

import { useEffect, useMemo, useState } from "react";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ModuleTabs, ResourceManager } from "@/components/modules/ResourceManager";
import { OPTIONS, errMsg, idOf, mApi, type Option } from "@/lib/moduleApi";
import { toast } from "@/lib/toast";

const KINDS = ["testimonial", "transfer_certificate", "character_certificate", "id_card", "admit_card", "custom"];

function Issue() {
  const [templates, setTemplates] = useState<any[]>([]);
  const [students, setStudents] = useState<Option[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  useEffect(() => {
    mApi.list("/documents/templates").then(setTemplates).catch(() => undefined);
    OPTIONS.students().then(setStudents);
  }, []);
  const visible = useMemo(() => students.filter((s) => !q || s.label.toLowerCase().includes(q.toLowerCase())).slice(0, 100), [students, q]);
  const issue = async () => {
    try {
      const r = await mApi.post("/documents/issue", { templateId, studentIds: Array.from(picked) });
      toast.success(`Issued ${r.data.length} document(s)`);
      for (const d of r.data.slice(0, 5)) await mApi.open(`/documents/issued/${idOf(d)}/pdf`);
      setPicked(new Set());
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle className="text-sm">Issue documents</CardTitle>
        <p className="text-xs text-muted-foreground">Each document gets a serial number and a QR-verifiable code ({"{{verifyUrl}}"}). Revoked documents show as revoked when scanned.</p>
      </CardHeader>
      <CardContent className="space-y-3">
        <select className="h-9 rounded-md border bg-background px-2 text-sm" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
          <option value="">Choose a template…</option>
          {templates.map((t) => (
            <option key={idOf(t)} value={idOf(t)}>
              {t.name} ({t.kind.replace(/_/g, " ")})
            </option>
          ))}
        </select>
        <Input placeholder="Search students…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
        <div className="max-h-72 overflow-y-auto rounded-md border divide-y">
          {visible.map((s) => (
            <label key={s.value} className="flex items-center gap-2 px-3 py-1.5 text-sm">
              <input
                type="checkbox"
                checked={picked.has(s.value)}
                onChange={(e) => {
                  const n = new Set(picked);
                  e.target.checked ? n.add(s.value) : n.delete(s.value);
                  setPicked(n);
                }}
              />
              {s.label}
            </label>
          ))}
        </div>
        <Button size="sm" onClick={issue} disabled={!templateId || picked.size === 0}>
          Issue for {picked.size} student(s)
        </Button>
      </CardContent>
    </Card>
  );
}

export default function DocumentsPage() {
  return (
    <>
      <Header title="Certificates & documents" />
      <main className="mx-auto w-full max-w-[1600px] p-4 sm:p-6 animate-in-page">
        <ModuleTabs
          tabs={[
            { key: "issue", label: "Issue", content: <Issue /> },
            {
              key: "issued",
              label: "Issued",
              content: (
                <ResourceManager
                  endpoint="/documents/issued"
                  title="Issued document"
                  readOnly
                  columns={[
                    { key: "serialNo", label: "Serial" },
                    { key: "kind", label: "Kind", render: (r) => String(r.kind).replace(/_/g, " ") },
                    { key: "studentName", label: "Student" },
                    { key: "issuedAt", label: "Issued", render: (r) => String(r.issuedAt).slice(0, 10) },
                    { key: "revokedAt", label: "Status", render: (r) => (r.revokedAt ? <Badge variant="destructive">revoked</Badge> : <Badge>valid</Badge>) },
                  ]}
                  fields={[]}
                  rowActions={(r, reload) => (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => mApi.open(`/documents/issued/${idOf(r)}/pdf`).catch((e) => toast.error(errMsg(e)))}>
                        PDF
                      </Button>
                      {!r.revokedAt && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            const reason = prompt("Why revoke this document?");
                            if (reason) await mApi.post(`/documents/issued/${idOf(r)}/revoke`, { reason }).then(reload).catch((e) => toast.error(errMsg(e)));
                          }}
                        >
                          Revoke
                        </Button>
                      )}
                    </>
                  )}
                />
              ),
            },
            {
              key: "templates",
              label: "Templates",
              content: (
                <ResourceManager
                  endpoint="/documents/templates"
                  title="Template"
                  columns={[
                    { key: "name", label: "Name" },
                    { key: "kind", label: "Kind", render: (r) => String(r.kind).replace(/_/g, " ") },
                    { key: "paper", label: "Paper" },
                    { key: "isActive", label: "Active" },
                  ]}
                  fields={[
                    { key: "name", label: "Name", required: true },
                    { key: "kind", label: "Kind", type: "select", required: true, options: KINDS.map((v) => ({ value: v, label: v.replace(/_/g, " ") })) },
                    { key: "paper", label: "Paper", type: "select", options: [{ value: "A4", label: "A4" }, { value: "ID_CARD", label: "ID card" }] },
                    { key: "landscape", label: "Landscape", type: "checkbox" },
                    {
                      key: "bodyHtml",
                      label: "Body (HTML)",
                      type: "textarea",
                      required: true,
                      help: "Placeholders: {{institution}} {{student.name}} {{student.id}} {{student.roll}} {{student.class}} {{student.dob}} {{father}} {{mother}} {{guardian}} {{serial}} {{date}} {{verifyUrl}}. Scripts and external images are removed; embed images as data: URIs.",
                    },
                    { key: "isActive", label: "Active", type: "checkbox" },
                  ]}
                  defaults={{ paper: "A4", isActive: true, bodyHtml: "<h2>{{institution}}</h2>\n<h3>Testimonial</h3>\n<p>This is to certify that {{student.name}} (ID {{student.id}}), son/daughter of {{father}}, studied in {{student.class}}.</p>\n<p>Serial: {{serial}} · Date: {{date}}</p>\n<p>Verify: {{verifyUrl}}</p>" }}
                />
              ),
            },
          ]}
        />
      </main>
    </>
  );
}
