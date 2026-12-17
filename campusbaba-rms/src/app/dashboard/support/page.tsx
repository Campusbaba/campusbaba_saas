"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { listSupportTickets, getSupportTicket, replySupportTicket, type SupportTicketSummary } from "@/lib/api";

interface Message {
  from: "tenant" | "support";
  body: string;
  internal?: boolean;
  at: string;
}

const STATUSES = ["open", "pending_customer", "resolved", "closed"];

/** Support inbox across all organizations. Internal notes are never shown to the organization. */
export default function SupportPage() {
  const [tickets, setTickets] = useState<SupportTicketSummary[]>([]);
  const [status, setStatus] = useState<string>("open");
  const [sel, setSel] = useState<SupportTicketSummary | null>(null);
  const [thread, setThread] = useState<Message[]>([]);
  const [reply, setReply] = useState("");
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = () =>
    listSupportTickets(status || undefined)
      .then((r) => setTickets(r.data))
      .catch((e) => toast.error(e?.response?.data?.message || "Could not load tickets"));
  useEffect(() => {
    load();
  }, [status]);

  const openTicket = async (t: SupportTicketSummary) => {
    setSel(t);
    const r = await getSupportTicket(t.tenant, t.id).catch(() => null);
    setThread(r?.data?.messages || []);
  };

  const send = async (nextStatus?: string) => {
    if (!sel || (!reply.trim() && !nextStatus)) return;
    setBusy(true);
    try {
      await replySupportTicket(sel.tenant, sel.id, reply.trim() || `Status changed to ${nextStatus}`, { internal, status: nextStatus });
      setReply("");
      await openTicket(sel);
      await load();
      toast.success(internal ? "Internal note added" : "Reply sent");
    } catch (e: any) {
      toast.error(e?.response?.data?.message || "Could not send");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
      <Card className="shadow-none lg:col-span-2">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Tickets</CardTitle>
          <div className="flex flex-wrap gap-1 pt-1">
            {["", ...STATUSES].map((s) => (
              <Button key={s || "all"} size="sm" variant={status === s ? "default" : "outline"} className="h-6 text-[11px]" onClick={() => setStatus(s)}>
                {s ? s.replace("_", " ") : "all"}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-1.5">
          {tickets.length === 0 && <p className="text-xs text-muted-foreground">No tickets.</p>}
          {tickets.map((t) => (
            <button key={`${t.tenant}-${t.id}`} onClick={() => openTicket(t)} className={`w-full text-left rounded-md border p-2.5 text-xs ${sel?.id === t.id ? "border-primary" : "border-border"}`}>
              <div className="flex justify-between gap-2">
                <span className="font-medium truncate">{t.subject}</span>
                <Badge variant={t.priority === "urgent" || t.priority === "high" ? "destructive" : "secondary"}>{t.priority}</Badge>
              </div>
              <div className="text-muted-foreground mt-0.5">
                {t.tenantName} · {t.ticketNo} · {t.category.replace("_", " ")} · {t.status.replace("_", " ")} · {t.messageCount} msg
              </div>
            </button>
          ))}
        </CardContent>
      </Card>

      <Card className="shadow-none lg:col-span-3">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">{sel ? sel.subject : "Select a ticket"}</CardTitle>
          {sel && <CardDescription className="text-xs">{sel.tenantName} ({sel.tenant}) · {sel.ticketNo}</CardDescription>}
        </CardHeader>
        {sel && (
          <CardContent className="space-y-3">
            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {thread.map((m, i) => (
                <div key={i} className={`rounded-md p-2.5 text-xs ${m.internal ? "bg-amber-500/10 border border-amber-500/30" : m.from === "support" ? "bg-primary/10 ml-8" : "bg-muted mr-8"}`}>
                  <div className="text-[10px] text-muted-foreground mb-1">
                    {m.internal ? "Internal note" : m.from === "support" ? "CampusBaba support" : "Organization"} · {new Date(m.at).toLocaleString()}
                  </div>
                  <div className="whitespace-pre-wrap">{m.body}</div>
                </div>
              ))}
            </div>
            <Textarea value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply…" rows={4} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs">
                <Switch checked={internal} onCheckedChange={setInternal} /> Internal note (hidden from the organization)
              </label>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={busy} onClick={() => send("resolved")}>
                  Mark resolved
                </Button>
                <Button size="sm" disabled={busy || !reply.trim()} onClick={() => send()}>
                  {internal ? "Add note" : "Send reply"}
                </Button>
              </div>
            </div>
          </CardContent>
        )}
      </Card>
    </div>
  );
}
