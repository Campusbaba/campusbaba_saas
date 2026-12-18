"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ModuleTabs, ResourceManager } from "@/components/modules/ResourceManager";
import { OPTIONS, bdt, errMsg, idOf, mApi, ymd } from "@/lib/moduleApi";
import { toast } from "@/lib/toast";

const METHODS = ["cash", "bkash", "nagad", "rocket", "bank", "card", "cheque"];
const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = { paid: "default", partial: "secondary", unpaid: "destructive", void: "outline" };

function SummaryCards() {
  const [s, setS] = useState<any>(null);
  useEffect(() => {
    mApi.get("/fees/summary").then(setS).catch(() => undefined);
  }, []);
  if (!s) return null;
  const items = [
    ["Collected today", bdt(s.collectedToday)],
    ["This month", bdt(s.collectedThisMonth)],
    ["Outstanding", bdt(s.outstanding)],
    ["Overdue invoices", String(s.overdueInvoices)],
  ];
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {items.map(([k, v]) => (
        <Card key={k} className="shadow-none">
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">{k}</div>
            <div className="text-xl font-semibold">{v}</div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

/** Counter collection: find a student's open invoices, take payment, print the 80mm receipt. */
function CollectPanel() {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<any | null>(null);
  const [pay, setPay] = useState({ amount: "", method: "cash", reference: "", note: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [unpaid, partial] = await Promise.all([mApi.list("/fees/invoices", { status: "unpaid" }), mApi.list("/fees/invoices", { status: "partial" })]);
    setInvoices([...partial, ...unpaid]);
  }, []);
  useEffect(() => {
    load().catch((e) => toast.error(errMsg(e)));
  }, [load]);

  const visible = useMemo(() => {
    const t = q.trim().toLowerCase();
    return invoices.filter((i) => !t || `${i.student?.name} ${i.student?.studentId} ${i.invoiceNo}`.toLowerCase().includes(t)).slice(0, 100);
  }, [invoices, q]);

  const collect = async () => {
    setBusy(true);
    try {
      const r = await mApi.post(`/fees/invoices/${idOf(sel)}/collect`, { amount: Number(pay.amount), method: pay.method, reference: pay.reference || undefined, note: pay.note || undefined });
      toast.success(`Receipt ${r.data.receipt.receiptNo} — balance ${bdt(r.data.invoice.balance)}`);
      await mApi.open(`/fees/receipts/${idOf(r.data.receipt)}/pdf`);
      setSel(null);
      load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by student name, ID or invoice number…" className="max-w-md" />
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Student</TableHead>
              <TableHead>Invoice</TableHead>
              <TableHead>Period</TableHead>
              <TableHead>Due</TableHead>
              <TableHead className="text-right">Net</TableHead>
              <TableHead className="text-right">Balance</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-xs text-muted-foreground py-6">
                  No open invoices.
                </TableCell>
              </TableRow>
            )}
            {visible.map((i) => (
              <TableRow key={idOf(i)}>
                <TableCell className="text-xs">
                  {i.student?.name} <span className="text-muted-foreground">{i.student?.studentId}</span>
                </TableCell>
                <TableCell className="text-xs font-mono">{i.invoiceNo}</TableCell>
                <TableCell className="text-xs">{i.period}</TableCell>
                <TableCell className="text-xs">{String(i.dueDate).slice(0, 10)}</TableCell>
                <TableCell className="text-xs text-right">{bdt(i.net)}</TableCell>
                <TableCell className="text-xs text-right font-medium">{bdt(i.balance)}</TableCell>
                <TableCell className="text-right">
                  <Button
                    size="sm"
                    onClick={() => {
                      setSel(i);
                      setPay({ amount: String(i.balance), method: "cash", reference: "", note: "" });
                    }}
                  >
                    Collect
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Dialog open={!!sel} onOpenChange={(o) => !o && setSel(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Collect — {sel?.student?.name} ({sel?.invoiceNo})
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 text-sm">
            <div className="text-xs text-muted-foreground">
              {(sel?.lines || []).map((l: any) => `${l.name} ${bdt(l.amount)}${l.waived ? ` (−${bdt(l.waived)})` : ""}`).join(" · ")}
            </div>
            <label className="grid gap-1 text-xs">
              Amount (balance {bdt(sel?.balance)})
              <Input type="number" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
            </label>
            <label className="grid gap-1 text-xs">
              Method
              <select className="h-9 rounded-md border bg-background px-2" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
                {METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            {pay.method !== "cash" && (
              <label className="grid gap-1 text-xs">
                Transaction / reference no.
                <Input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} />
              </label>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSel(null)}>
              Cancel
            </Button>
            <Button onClick={collect} disabled={busy || !Number(pay.amount)}>
              Collect & print receipt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function InvoicesPanel() {
  const [period, setPeriod] = useState(ymd().slice(0, 7));
  const [result, setResult] = useState<any>(null);
  const generate = async (dryRun: boolean) => {
    try {
      const r = await mApi.post("/fees/invoices/generate", { period, dryRun });
      setResult(r.data);
      toast.success(dryRun ? `Would create ${r.data.created} invoice(s)` : `Created ${r.data.created}, skipped ${r.data.skipped} existing`);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  return (
    <div className="space-y-4">
      <Card className="shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Generate invoices from fee structures</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs">
            Period
            <Input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
          </label>
          <Button variant="outline" size="sm" onClick={() => generate(true)}>
            Preview
          </Button>
          <Button size="sm" onClick={() => generate(false)}>
            Generate
          </Button>
          {result && <span className="text-xs text-muted-foreground">Students: {result.total} · new: {result.created} · existing: {result.skipped}</span>}
          <p className="w-full text-[11px] text-muted-foreground">Safe to run again: each student gets one invoice per structure per period. The scheduler also does this automatically every month.</p>
        </CardContent>
      </Card>
      <ResourceManager
        endpoint="/fees/invoices"
        title="Invoice"
        readOnly
        columns={[
          { key: "invoiceNo", label: "No." },
          { key: "student", label: "Student", render: (r) => r.student?.name },
          { key: "period", label: "Period" },
          { key: "net", label: "Net", render: (r) => bdt(r.net) },
          { key: "paid", label: "Paid", render: (r) => bdt(r.paid) },
          { key: "balance", label: "Balance", render: (r) => bdt(r.balance) },
          { key: "status", label: "Status", render: (r) => <Badge variant={STATUS_VARIANT[r.status] || "secondary"}>{r.status}</Badge> },
        ]}
        fields={[]}
        rowActions={(r, reload) => (
          <>
            {["unpaid", "partial"].includes(r.status) && (
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  const value = prompt("Waiver: enter an amount (e.g. 500) or a percentage (e.g. 10%)");
                  if (!value) return;
                  const reason = prompt("Reason for the waiver");
                  if (!reason) return;
                  const percent = value.trim().endsWith("%");
                  try {
                    await mApi.post(`/fees/invoices/${idOf(r)}/waivers`, { kind: percent ? "percent" : "flat", value: Number(value.replace("%", "")), reason });
                    toast.success("Waiver applied");
                    reload();
                  } catch (e) {
                    toast.error(errMsg(e));
                  }
                }}
              >
                Waive
              </Button>
            )}
            {Number(r.paid) === 0 && r.status !== "void" && (
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  const reason = prompt("Why void this invoice?");
                  if (!reason) return;
                  await mApi.post(`/fees/invoices/${idOf(r)}/void`, { reason }).then(reload).catch((e) => toast.error(errMsg(e)));
                }}
              >
                Void
              </Button>
            )}
          </>
        )}
      />
    </div>
  );
}

function DuesPanel() {
  const [data, setData] = useState<{ rows: any[]; totals: any } | null>(null);
  const [preview, setPreview] = useState<any>(null);
  useEffect(() => {
    mApi.raw("/fees/dues").then((r: any) => setData({ rows: r.data, totals: r.totals })).catch((e) => toast.error(errMsg(e)));
  }, []);
  const remind = async (dryRun: boolean) => {
    try {
      const r = await mApi.post("/fees/reminders", { dryRun });
      if (dryRun) setPreview(r.data);
      else toast.success(`Sent ${r.data.sent} SMS${r.data.stoppedForCredits ? " (stopped: out of SMS credits)" : ""}`);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const buckets = ["current", "1-30", "31-60", "61-90", "90+"];
  return (
    <div className="space-y-3">
      {data && (
        <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
          {["total", ...buckets].map((b) => (
            <Card key={b} className="shadow-none">
              <CardContent className="p-3">
                <div className="text-[11px] text-muted-foreground">{b === "total" ? "Total due" : `${b} days`}</div>
                <div className="font-semibold">{bdt(data.totals?.[b])}</div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <div className="flex gap-2 items-center">
        <Button size="sm" variant="outline" onClick={() => remind(true)}>
          Preview SMS reminders
        </Button>
        {preview && (
          <>
            <span className="text-xs">
              {preview.students} students, {preview.messages} SMS
            </span>
            <Button size="sm" onClick={() => confirm("Send due reminders now?") && remind(false)}>
              Send
            </Button>
          </>
        )}
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Student</TableHead>
              <TableHead className="text-right">Total</TableHead>
              {buckets.map((b) => (
                <TableHead key={b} className="text-right">
                  {b}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {(data?.rows || []).map((r) => (
              <TableRow key={r.studentId}>
                <TableCell className="text-xs">
                  {r.name} <span className="text-muted-foreground">{r.code}</span>
                </TableCell>
                <TableCell className="text-xs text-right font-medium">{bdt(r.total)}</TableCell>
                {buckets.map((b) => (
                  <TableCell key={b} className="text-xs text-right">
                    {r[b] ? bdt(r[b]) : ""}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export default function FeesPage() {
  return (
    <>
      <Header title="Fees" />
      <main className="mx-auto w-full max-w-[1600px] space-y-5 p-4 sm:p-6 animate-in-page">
        <SummaryCards />
        <ModuleTabs
          tabs={[
            { key: "collect", label: "Collect", content: <CollectPanel /> },
            { key: "invoices", label: "Invoices", content: <InvoicesPanel /> },
            { key: "dues", label: "Dues & reminders", content: <DuesPanel /> },
            {
              key: "online",
              label: "Online payments",
              content: (
                <ResourceManager
                  endpoint="/fees/online-payments"
                  title="Online payment"
                  description="Gateway checkouts started by guardians and students. 'needs_review' means the gateway confirmed money that did not match the invoice: check it and collect or refund it by hand."
                  readOnly
                  columns={[
                    { key: "createdAt", label: "Started", render: (r) => String(r.createdAt || "").slice(0, 16).replace("T", " ") },
                    { key: "gateway", label: "Gateway" },
                    { key: "amount", label: "Amount", render: (r) => bdt(r.amount) },
                    { key: "status", label: "Status", render: (r) => <Badge variant={r.status === "paid" ? "default" : r.status === "needs_review" ? "destructive" : "secondary"}>{r.status}</Badge> },
                    { key: "transactionId", label: "Gateway TrxID" },
                    { key: "receiptNo", label: "Receipt" },
                    { key: "failureReason", label: "Note" },
                  ]}
                  fields={[]}
                />
              ),
            },
            {
              key: "receipts",
              label: "Receipts",
              content: (
                <ResourceManager
                  endpoint="/fees/receipts"
                  title="Receipt"
                  readOnly
                  columns={[
                    { key: "receiptNo", label: "No." },
                    { key: "student", label: "Student", render: (r) => r.student?.name },
                    { key: "amount", label: "Amount", render: (r) => bdt(r.amount) },
                    { key: "method", label: "Method" },
                    { key: "reference", label: "Ref." },
                    { key: "receivedAt", label: "Date", render: (r) => String(r.receivedAt).slice(0, 10) },
                    { key: "voidedAt", label: "", render: (r) => (r.voidedAt ? <Badge variant="outline">void</Badge> : "") },
                  ]}
                  fields={[]}
                  rowActions={(r, reload) => (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => mApi.open(`/fees/receipts/${idOf(r)}/pdf`).catch((e) => toast.error(errMsg(e)))}>
                        Print
                      </Button>
                      {!r.voidedAt && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            const reason = prompt("Why void this receipt?");
                            if (reason) await mApi.post(`/fees/receipts/${idOf(r)}/void`, { reason }).then(reload).catch((e) => toast.error(errMsg(e)));
                          }}
                        >
                          Void
                        </Button>
                      )}
                    </>
                  )}
                />
              ),
            },
            {
              key: "structures",
              label: "Fee structures",
              content: (
                <ResourceManager
                  endpoint="/fees/structures"
                  title="Fee structure"
                  columns={[
                    { key: "name", label: "Name" },
                    { key: "classRoomId", label: "Class" },
                    { key: "batchId", label: "Batch" },
                    { key: "frequency", label: "Frequency" },
                    { key: "items", label: "Total", render: (r) => bdt((r.items || []).reduce((s: number, i: any) => s + Number(i.amount), 0)) },
                  ]}
                  fields={[
                    { key: "name", label: "Name", required: true },
                    { key: "classRoomId", label: "Class", type: "select", options: OPTIONS.classes },
                    { key: "classLevelId", label: "or Class level", type: "select", options: OPTIONS.classLevels },
                    { key: "batchId", label: "or Coaching batch", type: "select", options: OPTIONS.batches },
                    { key: "frequency", label: "Frequency", type: "select", options: ["monthly", "termly", "yearly", "one_time"].map((v) => ({ value: v, label: v })) },
                    { key: "dueDay", label: "Due day of month", type: "number" },
                    { key: "items", label: "Items", type: "json", required: true, help: 'e.g. [{"feeHeadId":"<id from Fee heads>","amount":1500}]' },
                    { key: "isActive", label: "Active", type: "checkbox" },
                  ]}
                  defaults={{ frequency: "monthly", dueDay: 10, isActive: true }}
                />
              ),
            },
            {
              key: "heads",
              label: "Fee heads",
              content: (
                <ResourceManager
                  endpoint="/fees/heads"
                  title="Fee head"
                  invalidates="feeHeads"
                  columns={[
                    { key: "code", label: "Code" },
                    { key: "name", label: "Name" },
                    { key: "category", label: "Category" },
                    { key: "id", label: "ID (for structures)", render: (r) => <code className="text-[10px]">{idOf(r)}</code> },
                  ]}
                  fields={[
                    { key: "name", label: "Name", required: true },
                    { key: "code", label: "Code", required: true },
                    { key: "category", label: "Category", type: "select", options: ["tuition", "admission", "exam", "transport", "hostel", "library", "session", "other"].map((v) => ({ value: v, label: v })) },
                    { key: "isRefundable", label: "Refundable", type: "checkbox" },
                  ]}
                />
              ),
            },
            {
              key: "fines",
              label: "Late fines",
              content: (
                <div className="space-y-3">
                  <Button size="sm" variant="outline" onClick={() => mApi.post("/fees/fines/apply", {}).then((r) => toast.success(`Updated ${r.data.updated} invoice(s)`)).catch((e) => toast.error(errMsg(e)))}>
                    Apply fines now
                  </Button>
                  <ResourceManager
                    endpoint="/fees/fine-rules"
                    title="Fine rule"
                    columns={[
                      { key: "name", label: "Name" },
                      { key: "kind", label: "Kind" },
                      { key: "amount", label: "Amount" },
                      { key: "graceDays", label: "Grace days" },
                      { key: "maxAmount", label: "Cap" },
                    ]}
                    fields={[
                      { key: "name", label: "Name", required: true },
                      { key: "kind", label: "Kind", type: "select", required: true, options: [{ value: "flat", label: "Flat amount" }, { value: "per_day", label: "Per day late" }, { value: "percent", label: "Percent of balance" }] },
                      { key: "amount", label: "Amount / percent", type: "number", required: true },
                      { key: "graceDays", label: "Grace days", type: "number" },
                      { key: "maxAmount", label: "Maximum fine", type: "number" },
                      { key: "isActive", label: "Active", type: "checkbox" },
                    ]}
                    defaults={{ isActive: true, graceDays: 0 }}
                  />
                </div>
              ),
            },
          ]}
        />
      </main>
    </>
  );
}
