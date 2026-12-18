"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ModuleTabs, ResourceManager } from "@/components/modules/ResourceManager";
import { OPTIONS, errMsg, idOf, mApi, ymd, type Option } from "@/lib/moduleApi";
import { toast } from "@/lib/toast";

const STAGES = ["new", "contacted", "visited", "test_scheduled", "admitted", "lost"];
const SOURCES = ["walk_in", "phone", "facebook", "website", "referral", "sms_campaign", "other"];
const opt = (xs: string[]) => xs.map((v) => ({ value: v, label: v.replace(/_/g, " ") }));

function Funnel() {
  const [f, setF] = useState<any>(null);
  useEffect(() => {
    mApi.get("/admissions/funnel").then(setF).catch(() => undefined);
  }, []);
  if (!f) return null;
  return (
    <div className="grid grid-cols-2 md:grid-cols-8 gap-2">
      <Card className="shadow-none">
        <CardContent className="p-3">
          <div className="text-[11px] text-muted-foreground">Enquiries (90d)</div>
          <div className="text-lg font-semibold">{f.total}</div>
        </CardContent>
      </Card>
      {STAGES.map((s) => (
        <Card key={s} className="shadow-none">
          <CardContent className="p-3">
            <div className="text-[11px] text-muted-foreground capitalize">{s.replace("_", " ")}</div>
            <div className="text-lg font-semibold">{f.byStage[s]}</div>
          </CardContent>
        </Card>
      ))}
      <Card className="shadow-none">
        <CardContent className="p-3">
          <div className="text-[11px] text-muted-foreground">Conversion · follow-ups due</div>
          <div className="text-lg font-semibold">
            {f.conversionRate}% · {f.followUpsDue}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function ConvertDialog({ lead, onClose }: { lead: any; onClose: (done: boolean) => void }) {
  const [classes, setClasses] = useState<Option[]>([]);
  const [batches, setBatches] = useState<Option[]>([]);
  const [heads, setHeads] = useState<Option[]>([]);
  const [f, setF] = useState<any>({});
  useEffect(() => {
    OPTIONS.classes().then(setClasses);
    OPTIONS.batches().then(setBatches);
    OPTIONS.feeHeads().then(setHeads);
    const [first, ...rest] = String(lead.studentName || "").split(" ");
    const [gFirst, ...gRest] = String(lead.guardianName || "Guardian").split(" ");
    setF({ firstName: first, lastName: rest.join(" "), gFirst, gLast: gRest.join(" "), phone: lead.phone, classRoomId: lead.classRoomId || "", batchId: lead.batchId || "", feeHeadId: "", amount: "", dueDate: ymd() });
  }, [lead]);
  const set = (k: string, v: string) => setF((p: any) => ({ ...p, [k]: v }));
  const submit = async () => {
    try {
      const r = await mApi.post(`/admissions/leads/${idOf(lead)}/convert`, {
        firstName: f.firstName,
        lastName: f.lastName || undefined,
        classRoomId: f.classRoomId || undefined,
        batchId: f.batchId || undefined,
        guardian: { firstName: f.gFirst, lastName: f.gLast || undefined, phone: f.phone },
        admissionFee: f.feeHeadId && Number(f.amount) > 0 ? { feeHeadId: f.feeHeadId, amount: Number(f.amount), dueDate: f.dueDate } : undefined,
      });
      toast.success(`Admitted as ${r.data.student.studentId}`);
      onClose(true);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const sel = (k: string, label: string, options: Option[]) => (
    <label className="grid gap-1 text-xs">
      {label}
      <select className="h-9 rounded-md border bg-background px-2 text-sm" value={f[k] || ""} onChange={(e) => set(k, e.target.value)}>
        <option value="">—</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
  const inp = (k: string, label: string, type = "text") => (
    <label className="grid gap-1 text-xs">
      {label}
      <Input type={type} value={f[k] || ""} onChange={(e) => set(k, e.target.value)} />
    </label>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Admit {lead.studentName}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          {inp("firstName", "First name")}
          {inp("lastName", "Last name")}
          {inp("gFirst", "Guardian first name")}
          {inp("gLast", "Guardian last name")}
          {inp("phone", "Guardian mobile")}
          {sel("classRoomId", "Class", classes)}
          {sel("batchId", "or Batch", batches)}
          {sel("feeHeadId", "Admission fee head", heads)}
          {inp("amount", "Admission fee (৳)", "number")}
          {inp("dueDate", "Fee due date", "date")}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onClose(false)}>
            Cancel
          </Button>
          <Button onClick={submit}>Admit student</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function AdmissionsPage() {
  const [converting, setConverting] = useState<{ lead: any; reload: () => void } | null>(null);
  const [stage, setStage] = useState("");
  const formUrl = typeof window !== "undefined" ? `${window.location.origin}/admission` : "/admission";
  return (
    <>
      <Header title="Admissions" />
      <main className="mx-auto w-full max-w-[1600px] space-y-5 p-4 sm:p-6 animate-in-page">
        <Funnel />
        <ModuleTabs
          tabs={[
            {
              key: "leads",
              label: "Enquiries",
              content: (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1">
                    {["", ...STAGES].map((s) => (
                      <Button key={s || "all"} size="sm" variant={stage === s ? "default" : "outline"} className="h-7 text-xs capitalize" onClick={() => setStage(s)}>
                        {s ? s.replace("_", " ") : "all"}
                      </Button>
                    ))}
                  </div>
                  <ResourceManager
                    endpoint="/admissions/leads"
                    title="Enquiry"
                    filters={stage ? { stage } : undefined}
                    columns={[
                      { key: "studentName", label: "Student" },
                      { key: "guardianName", label: "Guardian" },
                      { key: "phone", label: "Mobile" },
                      { key: "source", label: "Source" },
                      { key: "stage", label: "Stage", render: (r) => <Badge variant={r.stage === "admitted" ? "default" : r.stage === "lost" ? "outline" : "secondary"}>{String(r.stage).replace("_", " ")}</Badge> },
                      { key: "followUpAt", label: "Follow up", render: (r) => (r.followUpAt ? String(r.followUpAt).slice(0, 10) : "") },
                    ]}
                    fields={[
                      { key: "studentName", label: "Student name", required: true },
                      { key: "guardianName", label: "Guardian name" },
                      { key: "phone", label: "Mobile", required: true },
                      { key: "source", label: "Source", type: "select", options: opt(SOURCES) },
                      { key: "classRoomId", label: "Interested class", type: "select", options: OPTIONS.classes },
                      { key: "batchId", label: "Interested batch", type: "select", options: OPTIONS.batches },
                      { key: "followUpAt", label: "Follow-up date", type: "date" },
                      { key: "notes", label: "Notes", type: "textarea" },
                    ]}
                    defaults={{ source: "walk_in" }}
                    rowActions={(r, reload) =>
                      !["admitted", "lost"].includes(r.stage) && (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              const note = prompt("What happened? (call / visit note)");
                              if (!note) return;
                              const type = confirm("Was this a campus visit? OK = visit, Cancel = call") ? "visit" : "call";
                              await mApi.post(`/admissions/leads/${idOf(r)}/activities`, { type, note }).then(reload).catch((e) => toast.error(errMsg(e)));
                            }}
                          >
                            Log
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setConverting({ lead: r, reload })}>
                            Admit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              const lostReason = prompt("Why was this enquiry lost?");
                              if (lostReason) await mApi.post(`/admissions/leads/${idOf(r)}/stage`, { stage: "lost", lostReason }).then(reload).catch((e) => toast.error(errMsg(e)));
                            }}
                          >
                            Lost
                          </Button>
                        </>
                      )
                    }
                  />
                </div>
              ),
            },
            {
              key: "applications",
              label: "Online applications",
              content: (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Public form: <code>{`/api/v1/public/admissions/<your-subdomain>`}</code> (embed on your website; protected by Turnstile and rate limits). Each submission also creates a website enquiry. Page: {formUrl}
                  </p>
                  <ResourceManager
                    endpoint="/admissions/applications"
                    title="Application"
                    readOnly
                    columns={[
                      { key: "studentName", label: "Student" },
                      { key: "guardianName", label: "Guardian" },
                      { key: "phone", label: "Mobile" },
                      { key: "message", label: "Message" },
                      { key: "status", label: "Status", render: (r) => <Badge variant="secondary">{r.status}</Badge> },
                      { key: "createdAt", label: "Received", render: (r) => String(r.createdAt).slice(0, 10) },
                    ]}
                    fields={[]}
                    rowActions={(r, reload) =>
                      !["admitted", "rejected"].includes(r.status) && (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => mApi.post(`/admissions/applications/${idOf(r)}/decision`, { decision: "shortlisted" }).then(reload).catch((e) => toast.error(errMsg(e)))}>
                            Shortlist
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              const note = prompt("Reason for rejecting");
                              if (note !== null) await mApi.post(`/admissions/applications/${idOf(r)}/decision`, { decision: "rejected", note }).then(reload).catch((e) => toast.error(errMsg(e)));
                            }}
                          >
                            Reject
                          </Button>
                        </>
                      )
                    }
                  />
                </div>
              ),
            },
          ]}
        />
        {converting && (
          <ConvertDialog
            lead={converting.lead}
            onClose={(done) => {
              if (done) converting.reload();
              setConverting(null);
            }}
          />
        )}
      </main>
    </>
  );
}
