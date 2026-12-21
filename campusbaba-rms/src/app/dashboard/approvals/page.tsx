"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { listApprovals, decideApproval, getMe } from "@/lib/api";

interface Approval {
  id: string;
  action: string;
  targetId: string;
  payload: Record<string, unknown>;
  reason: string;
  requestedBy: string;
  requestedAt: string;
  expiresAt: string;
  status: string;
  decidedBy?: string | null;
  decisionNote?: string | null;
  error?: string | null;
}

const ACTION_LABELS: Record<string, string> = { "tenant.purge": "Purge organization data" };

/** Four-eyes queue: irreversible actions wait here until a second platform admin decides. */
export default function ApprovalsPage() {
  const [items, setItems] = useState<Approval[]>([]);
  const [me, setMe] = useState<{ id: string; canApprove: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () =>
    listApprovals()
      .then((r) => setItems(r.data))
      .catch((e) => toast.error(e?.response?.data?.message || "Could not load approvals"));

  useEffect(() => {
    load();
    getMe().then((r) =>
      setMe({ id: r.data.admin.id, canApprove: r.data.permissions.includes("platform:tenants:purge:approve") })
    );
  }, []);

  const decide = async (a: Approval, decision: "approve" | "reject") => {
    const note = prompt(decision === "approve" ? "Approval note (optional)" : "Why are you rejecting this?") ?? undefined;
    if (decision === "approve" && !confirm(`Approve "${ACTION_LABELS[a.action] || a.action}" for ${a.targetId}? This runs immediately and cannot be undone.`)) return;
    setBusy(true);
    try {
      const r = await decideApproval(a.id, decision, note);
      if (r.data.status === "failed") toast.error(`Execution failed: ${r.data.error}`);
      else toast.success(decision === "approve" ? "Approved and executed" : "Rejected");
      await load();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || "Could not record the decision");
    } finally {
      setBusy(false);
    }
  };

  const pending = items.filter((i) => i.status === "pending");
  const history = items.filter((i) => i.status !== "pending");

  return (
    <div className="space-y-4">
      <Card className="shadow-none">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Waiting for a second approver ({pending.length})</CardTitle>
          <CardDescription className="text-xs">
            You cannot approve a request you made. Requests expire after 72 hours.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {pending.length === 0 && <p className="text-xs text-muted-foreground">Nothing is waiting.</p>}
          {pending.map((a) => {
            const mine = me?.id === a.requestedBy;
            return (
              <div key={a.id} className="rounded-md border border-border p-3 flex flex-wrap items-start justify-between gap-3">
                <div className="text-xs space-y-1">
                  <div className="font-medium">
                    {ACTION_LABELS[a.action] || a.action}: <span className="font-mono">{a.targetId}</span>
                    {a.payload?.force === true && <Badge variant="destructive" className="ml-2 text-[10px]">Skips retention window</Badge>}
                  </div>
                  <div className="text-muted-foreground">“{a.reason}”</div>
                  <div className="text-muted-foreground">
                    Requested {new Date(a.requestedAt).toLocaleString()} · expires {new Date(a.expiresAt).toLocaleString()}
                    {mine && " · requested by you"}
                  </div>
                </div>
                <div className="space-x-1">
                  <Button size="sm" variant="outline" className="h-8 text-xs" disabled={busy || !me?.canApprove} onClick={() => decide(a, "reject")}>
                    Reject
                  </Button>
                  <Button size="sm" className="h-8 text-xs" disabled={busy || mine || !me?.canApprove} onClick={() => decide(a, "approve")}>
                    Approve
                  </Button>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">History</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-muted-foreground">
              <tr className="border-b border-border">
                <th className="py-2 pr-3 font-medium">Action</th>
                <th className="py-2 pr-3 font-medium">Target</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 font-medium">Requested</th>
              </tr>
            </thead>
            <tbody>
              {history.map((a) => (
                <tr key={a.id} className="border-b border-border/60">
                  <td className="py-2 pr-3">{ACTION_LABELS[a.action] || a.action}</td>
                  <td className="py-2 pr-3 font-mono">{a.targetId}</td>
                  <td className="py-2 pr-3">
                    <Badge variant={a.status === "failed" ? "destructive" : "outline"} className="text-[10px]">{a.status}</Badge>
                  </td>
                  <td className="py-2">{new Date(a.requestedAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
