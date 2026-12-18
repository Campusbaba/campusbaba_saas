"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getTenantHealth, getTenantOnboarding, adjustSmsCredits, getMe, type TenantHealth } from "@/lib/api";
import { DemoWorkspacesCard } from "@/components/demo/DemoWorkspacesCard";

const BAND: Record<TenantHealth["band"], { label: string; variant: "default" | "secondary" | "destructive" }> = {
  healthy: { label: "Healthy", variant: "default" },
  watch: { label: "Watch", variant: "secondary" },
  at_risk: { label: "At risk", variant: "destructive" },
};

/** Health score per organization (activity, onboarding, billing, usage) with the reasons behind it. */
export default function HealthPage() {
  const [rows, setRows] = useState<TenantHealth[]>([]);
  const [summary, setSummary] = useState({ healthy: 0, watch: 0, atRisk: 0 });
  const [filter, setFilter] = useState<"all" | TenantHealth["band"]>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [steps, setSteps] = useState<Record<string, { label: string; done: boolean }[]>>({});
  const [canCredit, setCanCredit] = useState(false);

  const load = () =>
    getTenantHealth()
      .then((r) => {
        setRows(r.data);
        setSummary(r.summary);
      })
      .catch((e) => toast.error(e?.response?.data?.message || "Could not load tenant health"));

  useEffect(() => {
    load();
    getMe().then((r) => setCanCredit(r.data.permissions.includes("platform:billing:approve"))).catch(() => undefined);
  }, []);

  const visible = useMemo(() => rows.filter((r) => filter === "all" || r.band === filter), [rows, filter]);

  const toggle = async (tenant: string) => {
    if (open === tenant) return setOpen(null);
    setOpen(tenant);
    if (!steps[tenant]) {
      const r = await getTenantOnboarding(tenant).catch(() => null);
      if (r) setSteps((s) => ({ ...s, [tenant]: r.data.steps }));
    }
  };

  const credit = async (row: TenantHealth) => {
    const raw = prompt(`SMS credits to add for ${row.name} (negative to remove):`, "1000");
    if (!raw) return;
    const delta = Number(raw);
    if (!Number.isInteger(delta) || delta === 0) return toast.error("Enter a whole number");
    const reason = prompt("Reason (e.g. invoice or payment reference):");
    if (!reason || reason.trim().length < 5) return toast.error("A reason of at least 5 characters is required");
    try {
      const r = await adjustSmsCredits(row.tenant, delta, reason.trim());
      toast.success(`New balance: ${r.data.balance} credits`);
      load();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || "Could not adjust credits");
    }
  };

  return (
    <div className="space-y-4">
      <DemoWorkspacesCard />
      <div className="grid grid-cols-3 gap-3">
        {([
          ["healthy", summary.healthy],
          ["watch", summary.watch],
          ["at_risk", summary.atRisk],
        ] as const).map(([band, n]) => (
          <button key={band} onClick={() => setFilter(filter === band ? "all" : band)} className="text-left">
            <Card className={`shadow-none ${filter === band ? "ring-1 ring-primary" : ""}`}>
              <CardContent className="p-4">
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{BAND[band].label}</div>
                <div className="text-2xl font-semibold">{n}</div>
              </CardContent>
            </Card>
          </button>
        ))}
      </div>

      <Card className="shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Organizations by health (lowest first)</CardTitle>
          <CardDescription className="text-xs">Score starts at 100 and loses points for inactivity, incomplete onboarding, past-due billing and missing usage. Click a row for the onboarding checklist.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Organization</TableHead>
                <TableHead>Score</TableHead>
                <TableHead>Onboarding</TableHead>
                <TableHead>Usage</TableHead>
                <TableHead>Why</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((r) => (
                <Fragment key={r.tenant}>
                  <TableRow className="cursor-pointer" onClick={() => toggle(r.tenant)}>
                    <TableCell className="text-xs">
                      <div className="font-medium">{r.name}</div>
                      <div className="font-mono text-muted-foreground">
                        {r.tenant} · {r.status} · {r.plan}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm w-8">{r.score}</span>
                        <Badge variant={BAND[r.band].variant}>{BAND[r.band].label}</Badge>
                      </div>
                    </TableCell>
                    <TableCell className="w-32">
                      <Progress value={r.onboarding} className="h-1.5" />
                      <div className="text-[11px] text-muted-foreground mt-1">{r.onboarding}%</div>
                    </TableCell>
                    <TableCell className="text-[11px] text-muted-foreground">
                      {r.usage.students} students · {r.usage.attendance7d} attendance (7d) · {r.usage.receipts30d} receipts (30d) · {r.usage.smsCredits} SMS
                    </TableCell>
                    <TableCell className="text-[11px]">{r.reasons.length ? r.reasons.join("; ") : "—"}</TableCell>
                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      {canCredit && (
                        <Button size="sm" variant="outline" onClick={() => credit(r)}>
                          SMS credits
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                  {open === r.tenant && (
                    <TableRow>
                      <TableCell colSpan={6} className="bg-muted/40">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-1 text-xs">
                          {(steps[r.tenant] || []).map((s) => (
                            <div key={s.label} className={s.done ? "" : "text-muted-foreground"}>
                              {s.done ? "✓" : "○"} {s.label}
                            </div>
                          ))}
                          {!steps[r.tenant] && <span className="text-muted-foreground">Loading…</span>}
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
