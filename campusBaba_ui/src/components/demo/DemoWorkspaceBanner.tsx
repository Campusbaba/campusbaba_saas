"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { FlaskConical, Loader2, RotateCcw } from "lucide-react";
import api from "@/lib/axios";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

interface DemoStatus {
  slug: string;
  isDemo: boolean;
  lastResetAt: string | null;
  autoResetHours: number;
  nextResetAt: string | null;
}

const ADMIN_ROLES = new Set(["admin", "superadmin"]);

function relative(iso: string | null): string | null {
  if (!iso) return null;
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

/**
 * Shown to admins of a demo workspace only (the API decides what counts as one). Explains that
 * the data is sample data and offers a guarded "Reset demo data" action.
 */
export function DemoWorkspaceBanner({ className }: { className?: string }) {
  const { role } = useAuth();
  const isAdmin = ADMIN_ROLES.has(String(role || ""));
  const qc = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const { data } = useQuery({
    queryKey: ["demo", "status"],
    queryFn: async () => (await api.get("/demo/status")).data.data as DemoStatus,
    enabled: isAdmin,
    retry: false,
    staleTime: 60_000,
  });

  if (!isAdmin || !data?.isDemo) return null;

  const reset = async () => {
    setBusy(true);
    try {
      const res = await api.post("/demo/reset", { confirm: confirm.trim() });
      const d = res.data.data;
      toast.success(`Demo data reset: ${d.students} students, ${d.invoices} invoices, ${d.receipts} receipts.`);
      setOpen(false);
      setConfirm("");
      await qc.invalidateQueries();
      router.refresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || "Could not reset the demo data");
    } finally {
      setBusy(false);
    }
  };

  const last = relative(data.lastResetAt);

  return (
    <>
      <div className={cn("flex flex-col gap-3 rounded-xl border border-info/30 bg-info-bg px-4 py-3 sm:flex-row sm:items-center", className)}>
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-info/15 text-info">
          <FlaskConical className="size-4.5" />
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium text-foreground">This is a demo workspace with sample data</p>
          <p className="text-xs text-muted-foreground">
            Add, edit and delete anything — nothing here is real. Reset to the original sample data at any time
            {data.autoResetHours ? `; it also resets automatically every ${data.autoResetHours} h` : ""}.
            {last ? ` Last reset ${last}.` : ""}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setOpen(true)} className="shrink-0">
          <RotateCcw className="size-3.5" /> Reset demo data
        </Button>
      </div>

      <Dialog open={open} onOpenChange={(v) => !busy && setOpen(v)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset demo data?</DialogTitle>
            <DialogDescription>
              Everything in this workspace — students, fees, attendance, exams, notices and any changes you made — is deleted and replaced with fresh
              sample data. Demo logins keep working with the same passwords. This takes a few seconds.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="demo-confirm" className="text-sm">
              Type <span className="font-mono font-semibold">{data.slug}</span> to confirm
            </Label>
            <Input id="demo-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" disabled={busy} onKeyDown={(e) => e.key === "Enter" && confirm.trim() === data.slug && reset()} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button variant="destructive" onClick={reset} disabled={busy || confirm.trim() !== data.slug}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />} Reset now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
