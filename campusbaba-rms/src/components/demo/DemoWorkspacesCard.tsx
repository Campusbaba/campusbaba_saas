"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FlaskConical, Loader2, RotateCcw } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getDemoWorkspaces, resetDemoWorkspace, type DemoWorkspace } from "@/lib/api";

/** Platform view of the demo workspaces (DEMO_TENANTS on the API) with a reset action. */
export function DemoWorkspacesCard() {
  const [rows, setRows] = useState<DemoWorkspace[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = () =>
    getDemoWorkspaces()
      .then((r) => setRows(r.data))
      .catch(() => setRows([]));

  useEffect(() => {
    load();
  }, []);

  const reset = async (slug: string) => {
    if (!window.confirm(`Delete everything in '${slug}' and reload the sample data? Changes made by demo visitors are lost.`)) return;
    setBusy(slug);
    try {
      const r = await resetDemoWorkspace(slug);
      toast.success(`${r.message} ${r.data.students} students, ${r.data.invoices} invoices (${(r.data.durationMs / 1000).toFixed(1)} s).`);
      load();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || "Reset failed");
    } finally {
      setBusy(null);
    }
  };

  if (rows && rows.length === 0) return null;

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <FlaskConical className="size-4" /> Demo workspaces
        </CardTitle>
        <CardDescription>Sample-data workspaces for prospects. Resetting wipes visitor changes and reloads a full year of demo data.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {!rows ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          rows.map((w) => (
            <div key={w.slug} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {w.name || w.slug} <span className="font-mono text-xs text-muted-foreground">({w.slug})</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {w.lastResetAt ? `Last reset ${new Date(w.lastResetAt).toLocaleString()}` : "Not reset since the API started"}
                  {w.autoResetHours ? ` · auto-reset every ${w.autoResetHours} h` : " · manual reset only"}
                </p>
              </div>
              {!w.exists && <Badge variant="secondary">workspace missing</Badge>}
              <Button size="sm" variant="outline" disabled={!w.exists || busy === w.slug} onClick={() => reset(w.slug)}>
                {busy === w.slug ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />} Reset demo data
              </Button>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
