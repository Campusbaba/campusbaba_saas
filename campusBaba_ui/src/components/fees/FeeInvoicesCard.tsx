"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { mApi, bdt, errMsg, idOf } from "@/lib/moduleApi";

type Invoice = { id: string; invoiceNo: string; period?: string; dueDate?: string; net: number; paid: number; balance: number; status: string };
const GATEWAYS = [
  { code: "bkash", label: "bKash" },
  { code: "sslcommerz", label: "Card / Nagad / Rocket" },
] as const;

/** Fee invoices for one student with "Pay online" (guardian and student portals). */
export function FeeInvoicesCard({ studentId }: { studentId?: string }) {
  const [rows, setRows] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string>("");

  const load = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    try {
      setRows(await mApi.list<Invoice>("/fees/invoices", { studentId }));
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [studentId]);
  useEffect(() => {
    load();
  }, [load]);

  const pay = async (inv: Invoice, gateway: string) => {
    setBusy(`${inv.id}:${gateway}`);
    try {
      const res = await mApi.post<{ data: { redirectUrl: string } }>(`/fees/invoices/${idOf(inv)}/pay-online`, { gateway });
      const url = new URL(res.data.redirectUrl);
      if (url.protocol !== "https:" && url.hostname !== "localhost") throw new Error("Unexpected payment page address");
      window.location.assign(url.toString());
    } catch (e) {
      toast.error(errMsg(e));
      setBusy("");
    }
  };

  const open = rows.filter((r) => r.status !== "void");
  return (
    <section className="card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-foreground">Fee invoices</h2>
        <span className="text-sm text-muted-foreground">Due: {bdt(open.reduce((s, r) => s + Number(r.balance || 0), 0))}</span>
      </div>
      {loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : open.length === 0 ? (
        <p className="text-sm text-muted-foreground">No invoices.</p>
      ) : (
        <div className="divide-y">
          {open.map((inv) => (
            <div key={inv.id} className="flex flex-wrap items-center gap-3 py-2">
              <div className="min-w-40">
                <div className="font-medium">{inv.invoiceNo}</div>
                <div className="text-xs text-muted-foreground">{inv.period || ""}{inv.dueDate ? ` · due ${String(inv.dueDate).slice(0, 10)}` : ""}</div>
              </div>
              <div className="text-sm">Total {bdt(inv.net)} · Paid {bdt(inv.paid)}</div>
              <Badge variant={inv.status === "paid" ? "default" : inv.status === "overdue" ? "destructive" : "secondary"} className="capitalize">{inv.status}</Badge>
              <div className="ml-auto flex gap-2">
                {Number(inv.balance) > 0 &&
                  GATEWAYS.map((g) => (
                    <Button key={g.code} size="sm" variant={g.code === "bkash" ? "default" : "outline"} disabled={!!busy} onClick={() => pay(inv, g.code)}>
                      {busy === `${inv.id}:${g.code}` ? "Opening…" : `Pay ${bdt(inv.balance)} · ${g.label}`}
                    </Button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
