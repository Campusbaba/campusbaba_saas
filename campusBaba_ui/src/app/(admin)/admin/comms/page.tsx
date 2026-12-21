"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ModuleTabs, ResourceManager } from "@/components/modules/ResourceManager";
import { OPTIONS, errMsg, idOf, mApi, type Option } from "@/lib/moduleApi";
import { toast } from "@/lib/toast";

const AUDIENCES = [
  { value: "all_guardians", label: "All guardians" },
  { value: "class", label: "Guardians of a class" },
  { value: "batch", label: "Guardians of a batch" },
  { value: "students_with_dues", label: "Guardians with dues" },
  { value: "teachers", label: "Teachers" },
  { value: "staff", label: "All staff" },
  { value: "custom", label: "Custom numbers" },
];

function Compose() {
  const [type, setType] = useState("all_guardians");
  const [classRoomId, setClassRoomId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [phones, setPhones] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [message, setMessage] = useState("");
  const [sendAt, setSendAt] = useState("");
  const [preview, setPreview] = useState<any>(null);
  const [classes, setClasses] = useState<Option[]>([]);
  const [batches, setBatches] = useState<Option[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  useEffect(() => {
    OPTIONS.classes().then(setClasses);
    OPTIONS.batches().then(setBatches);
    mApi.list("/comms/templates").then(setTemplates).catch(() => undefined);
  }, []);

  const body = () => ({
    audience: { type, classRoomId: classRoomId || undefined, batchId: batchId || undefined, phones: type === "custom" ? phones.split(/[\s,;]+/).filter(Boolean) : undefined },
    templateId: templateId || undefined,
    message: templateId ? undefined : message,
  });

  const doPreview = async () => {
    try {
      const r = await mApi.post("/comms/send", { ...body(), dryRun: true });
      setPreview(r.data);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const send = async () => {
    if (!confirm(`Send to ${preview.recipients} recipient(s) using ${preview.creditsNeeded} credits?`)) return;
    try {
      const r = await mApi.post("/comms/send", { ...body(), dryRun: false });
      toast.success(`Sent ${r.data.sent}, failed ${r.data.failed}${r.data.stoppedForCredits ? " — stopped: out of credits" : ""}`);
      setPreview(null);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const schedule = async () => {
    if (!sendAt) return toast.error("Pick a date and time");
    try {
      await mApi.post("/comms/scheduled", { ...body(), sendAt: new Date(sendAt).toISOString() });
      toast.success("Scheduled");
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle className="text-sm">Compose SMS</CardTitle>
        <p className="text-xs text-muted-foreground">
          Placeholders: {"{{guardian}} {{student}} {{class}} {{amount}} {{institution}} {{date}}"}. Bangla text uses Unicode (70 characters per SMS part). Promotional messages are only sent 09:00–21:00 (BTRC).
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid md:grid-cols-3 gap-3">
          <label className="grid gap-1 text-xs">
            Audience
            <select className="h-9 rounded-md border bg-background px-2 text-sm" value={type} onChange={(e) => setType(e.target.value)}>
              {AUDIENCES.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          {type === "class" && (
            <label className="grid gap-1 text-xs">
              Class
              <select className="h-9 rounded-md border bg-background px-2 text-sm" value={classRoomId} onChange={(e) => setClassRoomId(e.target.value)}>
                <option value="">—</option>
                {classes.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {type === "batch" && (
            <label className="grid gap-1 text-xs">
              Batch
              <select className="h-9 rounded-md border bg-background px-2 text-sm" value={batchId} onChange={(e) => setBatchId(e.target.value)}>
                <option value="">—</option>
                {batches.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="grid gap-1 text-xs">
            Template
            <select className="h-9 rounded-md border bg-background px-2 text-sm" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              <option value="">Write a message</option>
              {templates.map((t) => (
                <option key={idOf(t)} value={idOf(t)}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {type === "custom" && <Textarea rows={3} value={phones} onChange={(e) => setPhones(e.target.value)} placeholder="01711000000, 01811000000 …" />}
        {!templateId && <Textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Your message…" />}
        <div className="flex flex-wrap gap-2 items-end">
          <Button size="sm" variant="outline" onClick={doPreview}>
            Preview & cost
          </Button>
          {preview && (
            <Button size="sm" onClick={send} disabled={preview.creditsNeeded > preview.balance}>
              Send now
            </Button>
          )}
          <label className="grid gap-1 text-xs ml-auto">
            Or schedule for
            <Input type="datetime-local" value={sendAt} onChange={(e) => setSendAt(e.target.value)} />
          </label>
          <Button size="sm" variant="outline" onClick={schedule}>
            Schedule
          </Button>
        </div>
        {preview && (
          <div className="rounded-md border p-3 text-xs space-y-1">
            <div>
              Recipients: <strong>{preview.recipients}</strong> · credits needed: <strong>{preview.creditsNeeded}</strong> · balance: <strong>{preview.balance}</strong> · encoding: {preview.encoding}
            </div>
            {preview.creditsNeeded > preview.balance && <div className="text-danger">Not enough credits. Ask CampusBaba support to top up.</div>}
            <div className="text-muted-foreground">Sample: “{preview.sample}”</div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Credits() {
  const [c, setC] = useState<any>(null);
  useEffect(() => {
    mApi.get("/comms/credits").then(setC).catch((e) => toast.error(errMsg(e)));
  }, []);
  if (!c) return null;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 max-w-md">
        <Card className="shadow-none">
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Balance</div>
            <div className="text-2xl font-semibold">{c.balance}</div>
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Used this month</div>
            <div className="text-2xl font-semibold">{c.usedThisMonth}</div>
          </CardContent>
        </Card>
      </div>
      <div className="rounded-md border divide-y text-xs">
        {c.ledger.map((l: any) => (
          <div key={idOf(l)} className="flex justify-between px-3 py-1.5">
            <span>{l.reason}</span>
            <span className={l.delta < 0 ? "text-danger" : "text-success"}>
              {l.delta > 0 ? "+" : ""}
              {l.delta} → {l.balanceAfter}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function CommsPage() {
  return (
    <>
      <Header title="Communication" />
      <main className="mx-auto w-full max-w-[1600px] p-4 sm:p-6 animate-in-page">
        <ModuleTabs
          tabs={[
            { key: "compose", label: "Compose", content: <Compose /> },
            {
              key: "templates",
              label: "Templates",
              content: (
                <ResourceManager
                  endpoint="/comms/templates"
                  title="SMS template"
                  columns={[
                    { key: "name", label: "Name" },
                    { key: "category", label: "Category" },
                    { key: "body", label: "Text" },
                    { key: "segments", label: "Parts", render: (r) => `${r.segments} (${r.encoding})` },
                  ]}
                  fields={[
                    { key: "name", label: "Name", required: true },
                    { key: "category", label: "Category", type: "select", options: ["transactional", "promotional", "attendance", "fees", "exam", "general"].map((v) => ({ value: v, label: v })) },
                    { key: "body", label: "Text", type: "textarea", required: true },
                    { key: "isActive", label: "Active", type: "checkbox" },
                  ]}
                  defaults={{ category: "general", isActive: true }}
                />
              ),
            },
            {
              key: "scheduled",
              label: "Scheduled",
              content: (
                <ResourceManager
                  endpoint="/comms/scheduled"
                  title="Scheduled message"
                  readOnly
                  columns={[
                    { key: "sendAt", label: "Send at", render: (r) => new Date(r.sendAt).toLocaleString() },
                    { key: "audience", label: "Audience", render: (r) => r.audience?.type },
                    { key: "message", label: "Message" },
                    { key: "estimatedRecipients", label: "Recipients" },
                    { key: "status", label: "Status", render: (r) => <Badge variant="secondary">{r.status}</Badge> },
                  ]}
                  fields={[]}
                  rowActions={(r, reload) =>
                    r.status === "scheduled" && (
                      <Button size="sm" variant="ghost" onClick={() => mApi.post(`/comms/scheduled/${idOf(r)}/cancel`).then(reload).catch((e) => toast.error(errMsg(e)))}>
                        Cancel
                      </Button>
                    )
                  }
                />
              ),
            },
            { key: "credits", label: "Credits", content: <Credits /> },
            {
              key: "logs",
              label: "Delivery log",
              content: (
                <ResourceManager
                  endpoint="/comms/logs"
                  title="SMS"
                  readOnly
                  columns={[
                    { key: "createdAt", label: "Time", render: (r) => new Date(r.createdAt).toLocaleString() },
                    { key: "recipient_phone", label: "To" },
                    { key: "category", label: "Category" },
                    { key: "segment_count", label: "Parts" },
                    { key: "status", label: "Status" },
                    { key: "message_body", label: "Message" },
                  ]}
                  fields={[]}
                />
              ),
            },
          ]}
        />
      </main>
    </>
  );
}
