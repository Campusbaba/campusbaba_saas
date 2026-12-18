"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ModuleTabs, ResourceManager } from "@/components/modules/ResourceManager";
import { OPTIONS, errMsg, idOf, mApi } from "@/lib/moduleApi";
import { toast } from "@/lib/toast";
import { DemoWorkspaceBanner } from "@/components/demo/DemoWorkspaceBanner";

const STEP_LINKS: Record<string, string> = {
  profile: "/admin/settings",
  academic_year: "/admin/academics",
  classes: "/admin/classrooms",
  subjects: "/admin/academics",
  staff: "/admin/teachers",
  students: "/admin/import",
  fees: "/admin/fees",
  sms: "/admin/comms",
  payments: "/admin/settings",
};

function Checklist() {
  const [c, setC] = useState<{ percent: number; steps: { key: string; label: string; done: boolean }[] } | null>(null);
  useEffect(() => {
    mApi.get("/org/setup-checklist").then(setC).catch((e) => toast.error(errMsg(e)));
  }, []);
  if (!c) return null;
  return (
    <Card className="shadow-none max-w-2xl">
      <CardHeader>
        <CardTitle className="text-sm">Setup progress — {c.percent}%</CardTitle>
        <div className="h-2 rounded bg-muted overflow-hidden">
          <div className="h-full bg-primary" style={{ width: `${c.percent}%` }} />
        </div>
      </CardHeader>
      <CardContent className="divide-y">
        {c.steps.map((s) => (
          <div key={s.key} className="flex items-center justify-between py-2 text-sm">
            <span className={s.done ? "text-muted-foreground line-through" : ""}>
              {s.done ? "✓" : "○"} {s.label}
            </span>
            {!s.done && (
              <Link href={STEP_LINKS[s.key] || "/admin/dashboard"} className="text-xs text-primary underline">
                Do it
              </Link>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function Support() {
  const [tickets, setTickets] = useState<any[]>([]);
  const [sel, setSel] = useState<any>(null);
  const [form, setForm] = useState({ subject: "", category: "technical", message: "" });
  const [reply, setReply] = useState("");
  const load = () => mApi.list("/org/support/tickets").then(setTickets).catch(() => undefined);
  useEffect(() => {
    load();
  }, []);
  const open = async (t: any) => setSel(await mApi.get(`/org/support/tickets/${idOf(t)}`));
  const create = async () => {
    try {
      await mApi.post("/org/support/tickets", form);
      toast.success("Ticket sent to CampusBaba support");
      setForm({ subject: "", category: "technical", message: "" });
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const send = async () => {
    try {
      await mApi.post(`/org/support/tickets/${idOf(sel)}/reply`, { message: reply });
      setReply("");
      open(sel);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <div className="space-y-3">
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle className="text-sm">New ticket</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Input placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
            <select className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {["technical", "billing", "data_correction", "feature_request", "training", "other"].map((c) => (
                <option key={c} value={c}>
                  {c.replace("_", " ")}
                </option>
              ))}
            </select>
            <Textarea rows={4} placeholder="Describe the problem" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
            <Button size="sm" onClick={create} disabled={form.subject.length < 3 || form.message.length < 5}>
              Send
            </Button>
          </CardContent>
        </Card>
        <div className="rounded-md border divide-y">
          {tickets.map((t) => (
            <button key={idOf(t)} onClick={() => open(t)} className="w-full text-left px-3 py-2 text-sm flex justify-between">
              <span>
                {t.ticketNo} · {t.subject}
              </span>
              <Badge variant="secondary">{String(t.status).replace("_", " ")}</Badge>
            </button>
          ))}
          {tickets.length === 0 && <p className="p-3 text-xs text-muted-foreground">No tickets yet.</p>}
        </div>
      </div>
      {sel && (
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle className="text-sm">
              {sel.ticketNo} · {sel.subject}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(sel.messages || []).map((m: any, i: number) => (
              <div key={i} className={`rounded-md p-2 text-xs ${m.from === "support" ? "bg-primary/10" : "bg-muted"}`}>
                <div className="text-[10px] text-muted-foreground">
                  {m.from === "support" ? "CampusBaba support" : "You"} · {new Date(m.at).toLocaleString()}
                </div>
                <div className="whitespace-pre-wrap">{m.body}</div>
              </div>
            ))}
            {sel.status !== "closed" && (
              <>
                <Textarea rows={3} value={reply} onChange={(e) => setReply(e.target.value)} />
                <div className="flex gap-2">
                  <Button size="sm" onClick={send} disabled={!reply.trim()}>
                    Reply
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => mApi.post(`/org/support/tickets/${idOf(sel)}/close`).then(() => open(sel).then(load))}>
                    Close ticket
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function SetupPage() {
  return (
    <>
      <Header title="Setup & support" />
      <main className="mx-auto w-full max-w-[1600px] space-y-5 p-4 sm:p-6 animate-in-page">
        <DemoWorkspaceBanner />
        <ModuleTabs
          tabs={[
            { key: "checklist", label: "Setup checklist", content: <Checklist /> },
            {
              key: "branches",
              label: "Branches",
              content: (
                <ResourceManager
                  endpoint="/org/branches"
                  title="Branch"
                  columns={[
                    { key: "code", label: "Code" },
                    { key: "name", label: "Name" },
                    { key: "address", label: "Address" },
                    { key: "isMain", label: "Main" },
                  ]}
                  fields={[
                    { key: "name", label: "Name", required: true },
                    { key: "code", label: "Code", required: true },
                    { key: "address", label: "Address" },
                    { key: "phone", label: "Phone" },
                    { key: "headStaffId", label: "Branch head", type: "select", options: OPTIONS.staff },
                    { key: "isMain", label: "Main branch", type: "checkbox" },
                  ]}
                />
              ),
            },
            { key: "support", label: "Support", content: <Support /> },
          ]}
        />
      </main>
    </>
  );
}
