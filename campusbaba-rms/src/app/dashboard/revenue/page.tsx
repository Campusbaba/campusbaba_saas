"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getRevenue, getDunning, sendDunningReminder, type RevenueLedger, type DunningRow } from "@/lib/api";

const bdt = (n: number) => `৳${(n || 0).toLocaleString("en-BD", { maximumFractionDigits: 0 })}`;

/** SaaS revenue ledger (collected / pending / outstanding / MRR) and the renewal (dunning) queue. */
export default function RevenuePage() {
  const [rev, setRev] = useState<RevenueLedger | null>(null);
  const [queue, setQueue] = useState<DunningRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = () => {
    getRevenue().then((r) => setRev(r.data)).catch((e) => toast.error(e?.response?.data?.message || "Could not load revenue"));
    getDunning(14).then((r) => setQueue(r.data)).catch(() => setQueue([]));
  };
  useEffect(load, []);

  const remind = async (row: DunningRow) => {
    setBusy(row.tenant);
    try {
      const r = await sendDunningReminder(row.tenant);
      toast.success(r.data.delivered ? `Reminder emailed to ${r.data.recipients} admin(s)` : "Reminder recorded (no email delivered)");
      load();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || "Could not send the reminder");
    } finally {
      setBusy(null);
    }
  };

  const kpis = rev
    ? [
        { label: "MRR", value: bdt(rev.mrr), hint: `ARR ${bdt(rev.arr)}` },
        { label: "Collected (12 mo)", value: bdt(rev.collected), hint: "Approved payments" },
        { label: "Pending verification", value: bdt(rev.pendingVerification), hint: "Waiting in Billing" },
        { label: "Outstanding", value: bdt(rev.outstanding), hint: `${rev.tenants.pastDue} past-due org(s)` },
        { label: "Projected (3 mo)", value: bdt(rev.projectedNext3Months), hint: `${rev.tenants.active} paying / ${rev.tenants.trialing} trialing` },
      ]
    : [];

  const max = Math.max(1, ...(rev?.byMonth || []).map((m) => m.collected + m.pending));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {kpis.map((k) => (
          <Card key={k.label} className="shadow-none">
            <CardContent className="p-4">
              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{k.label}</div>
              <div className="text-xl font-semibold mt-1">{k.value}</div>
              <div className="text-[11px] text-muted-foreground mt-0.5">{k.hint}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Collections by month</CardTitle>
          <CardDescription className="text-xs">Approved (solid) and pending verification (light), by review month.</CardDescription>
        </CardHeader>
        <CardContent>
          {!rev?.byMonth.length && <p className="text-xs text-muted-foreground">No payments recorded yet.</p>}
          <div className="space-y-1.5">
            {rev?.byMonth.map((m) => (
              <div key={m.month} className="flex items-center gap-3 text-xs">
                <span className="w-16 font-mono text-muted-foreground">{m.month}</span>
                <div className="flex-1 h-4 bg-muted rounded-sm overflow-hidden flex">
                  <div className="h-full bg-primary" style={{ width: `${(m.collected / max) * 100}%` }} title={`Collected ${bdt(m.collected)}`} />
                  <div className="h-full bg-primary/30" style={{ width: `${(m.pending / max) * 100}%` }} title={`Pending ${bdt(m.pending)}`} />
                </div>
                <span className="w-24 text-right">{bdt(m.collected)}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Renewal queue ({queue.length})</CardTitle>
          <CardDescription className="text-xs">
            Past-due organizations and those ending within 14 days. Reminders go to the organization&apos;s admins, at most once a day; the scheduler also sends them automatically at 7, 3, 1 and 0 days.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Organization</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Ends</TableHead>
                <TableHead className="text-right">Due / month</TableHead>
                <TableHead>Reminders</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {queue.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-xs text-muted-foreground">Nobody is due.</TableCell>
                </TableRow>
              )}
              {queue.map((r) => (
                <TableRow key={r.tenant}>
                  <TableCell className="text-xs">
                    <div className="font-medium">{r.name}</div>
                    <div className="font-mono text-muted-foreground">{r.tenant}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={r.status === "past_due" ? "destructive" : "secondary"}>{r.status.replace("_", " ")}</Badge>
                  </TableCell>
                  <TableCell className="text-xs">{r.daysLeft === null ? "—" : r.daysLeft <= 0 ? "ended" : `${r.daysLeft} day(s)`}</TableCell>
                  <TableCell className="text-right text-xs">{bdt(r.amountDue)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {r.dunningCount} sent{r.lastDunningAt ? `, last ${new Date(r.lastDunningAt).toLocaleDateString()}` : ""}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" disabled={busy === r.tenant} onClick={() => remind(r)}>
                      Send reminder
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
