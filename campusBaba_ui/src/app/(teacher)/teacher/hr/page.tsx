"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { bdt, errMsg, idOf, mApi } from "@/lib/moduleApi";
import { toast } from "@/lib/toast";

/** Staff self-service: leave balance and requests, own payslips. */
export default function MyHrPage() {
  const [balance, setBalance] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [slips, setSlips] = useState<any[]>([]);
  const [form, setForm] = useState({ leaveTypeId: "", from: "", to: "", reason: "" });

  const load = () => {
    mApi.get("/hr/leave-balance").then(setBalance).catch(() => undefined);
    mApi.list("/hr/leave-requests").then(setRequests).catch(() => undefined);
    mApi.get("/hr/me/payslips").then(setSlips).catch(() => undefined);
  };
  useEffect(load, []);

  const request = async () => {
    try {
      await mApi.post("/hr/leave-requests", form);
      toast.success("Leave requested");
      setForm({ leaveTypeId: "", from: "", to: "", reason: "" });
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <>
      <Header title="My leave & payslips" />
      <main className="mx-auto grid w-full max-w-[1600px] gap-4 p-4 sm:p-6 lg:grid-cols-2 animate-in-page">
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle className="text-sm">Leave balance ({new Date().getFullYear()})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {balance.map((b) => (
                <div key={b.leaveTypeId} className="rounded-md border p-2 text-xs">
                  <div className="font-medium">{b.name}</div>
                  <div className="text-muted-foreground">
                    {b.available} available · {b.used} used · {b.pending} pending
                  </div>
                </div>
              ))}
            </div>
            <div className="grid gap-2">
              <select className="h-9 rounded-md border bg-background px-2 text-sm" value={form.leaveTypeId} onChange={(e) => setForm({ ...form, leaveTypeId: e.target.value })}>
                <option value="">Leave type…</option>
                {balance.map((b) => (
                  <option key={b.leaveTypeId} value={b.leaveTypeId}>
                    {b.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <Input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />
                <Input type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />
              </div>
              <Textarea rows={2} placeholder="Reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
              <Button size="sm" onClick={request} disabled={!form.leaveTypeId || !form.from || !form.to || form.reason.length < 3}>
                Request leave
              </Button>
            </div>
            <div className="divide-y rounded-md border text-xs">
              {requests.map((r) => (
                <div key={idOf(r)} className="flex justify-between px-3 py-1.5">
                  <span>
                    {r.leaveType} · {r.from} → {r.to} ({r.days}d)
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge variant={r.status === "approved" ? "default" : "secondary"}>{r.status}</Badge>
                    {r.status === "pending" && (
                      <button className="underline" onClick={() => mApi.post(`/hr/leave-requests/${idOf(r)}/cancel`).then(load).catch((e) => toast.error(errMsg(e)))}>
                        cancel
                      </button>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle className="text-sm">Payslips</CardTitle>
          </CardHeader>
          <CardContent className="divide-y">
            {slips.length === 0 && <p className="text-xs text-muted-foreground">No payslips yet.</p>}
            {slips.map((s) => (
              <div key={idOf(s)} className="flex items-center justify-between py-2 text-sm">
                <span>
                  {s.period} · net {bdt(s.net)} <Badge variant="secondary">{s.status}</Badge>
                </span>
                <Button size="sm" variant="outline" onClick={() => mApi.open(`/hr/me/payslips/${idOf(s)}/pdf`).catch((e) => toast.error(errMsg(e)))}>
                  PDF
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      </main>
    </>
  );
}
