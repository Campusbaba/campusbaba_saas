"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ModuleTabs, ResourceManager } from "@/components/modules/ResourceManager";
import { OPTIONS, bdt, errMsg, idOf, mApi, ymd, type Option } from "@/lib/moduleApi";
import { toast } from "@/lib/toast";

const STAFF_STATUSES = ["present", "absent", "late", "half_day", "leave"];

function StaffAttendance() {
  const [date, setDate] = useState(ymd());
  const [staff, setStaff] = useState<Option[]>([]);
  const [marks, setMarks] = useState<Record<string, string>>({});
  useEffect(() => {
    OPTIONS.staff().then(setStaff);
  }, []);
  useEffect(() => {
    mApi
      .list("/hr/staff-attendance", { date })
      .then((rows) => setMarks(Object.fromEntries(rows.map((r: any) => [r.staffId, r.status]))))
      .catch(() => setMarks({}));
  }, [date]);
  const save = async () => {
    const records = staff.map((s) => ({ staffId: s.value, status: marks[s.value] || "present" }));
    try {
      const r = await mApi.post("/hr/staff-attendance/bulk", { date, records });
      toast.success(`Saved (${r.data.created} new, ${r.data.updated} updated)`);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  return (
    <div className="space-y-3">
      <div className="flex gap-2 items-end">
        <label className="grid gap-1 text-xs">
          Date
          <Input type="date" value={date} max={ymd()} onChange={(e) => setDate(e.target.value)} />
        </label>
        <Button size="sm" onClick={save}>
          Save attendance
        </Button>
      </div>
      <div className="rounded-md border divide-y">
        {staff.map((s) => (
          <div key={s.value} className="flex items-center justify-between px-3 py-2 text-sm">
            <span>{s.label}</span>
            <div className="flex gap-1">
              {STAFF_STATUSES.map((st) => (
                <Button key={st} size="sm" variant={(marks[s.value] || "present") === st ? "default" : "outline"} className="h-7 text-xs capitalize" onClick={() => setMarks({ ...marks, [s.value]: st })}>
                  {st.replace("_", " ")}
                </Button>
              ))}
            </div>
          </div>
        ))}
        {staff.length === 0 && <p className="p-3 text-xs text-muted-foreground">No staff yet.</p>}
      </div>
    </div>
  );
}

function Payroll() {
  const [period, setPeriod] = useState(ymd().slice(0, 7));
  const [preview, setPreview] = useState<any>(null);
  const [runs, setRuns] = useState<any[]>([]);
  const loadRuns = () => mApi.list("/hr/payroll/runs").then(setRuns).catch(() => setRuns([]));
  useEffect(() => {
    loadRuns();
  }, []);
  const run = async (dryRun: boolean) => {
    try {
      const r = await mApi.post("/hr/payroll/run", { period, dryRun });
      if (dryRun) setPreview(r.data);
      else {
        toast.success("Payroll created as draft — a second person must approve it");
        setPreview(null);
        loadRuns();
      }
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const act = async (id: string, action: "approve" | "pay" | "cancel") => {
    if (!confirm(`${action} this payroll?`)) return;
    try {
      await mApi.post(`/hr/payroll/runs/${id}/${action}`, action === "pay" ? { method: "bank-transfer" } : {});
      toast.success(`Payroll ${action === "pay" ? "paid (salary expense posted)" : action + "d"}`);
      loadRuns();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  return (
    <div className="space-y-4">
      <Card className="shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Run payroll</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2 items-end">
            <label className="grid gap-1 text-xs">
              Month
              <Input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
            </label>
            <Button size="sm" variant="outline" onClick={() => run(true)}>
              Preview
            </Button>
            <Button size="sm" onClick={() => run(false)} disabled={!preview}>
              Create draft
            </Button>
          </div>
          {preview && (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Staff</TableHead>
                    <TableHead className="text-right">Gross</TableHead>
                    <TableHead className="text-right">Deductions</TableHead>
                    <TableHead className="text-right">Net</TableHead>
                    <TableHead>Absent / unpaid leave</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.payslips.map((p: any) => (
                    <TableRow key={p.staffId}>
                      <TableCell className="text-xs">{p.staffName}</TableCell>
                      <TableCell className="text-xs text-right">{bdt(p.gross)}</TableCell>
                      <TableCell className="text-xs text-right">{bdt(p.totalDeductions)}</TableCell>
                      <TableCell className="text-xs text-right font-medium">{bdt(p.net)}</TableCell>
                      <TableCell className="text-xs">
                        {p.attendance.absentDays} / {p.attendance.unpaidLeaveDays} of {p.attendance.workingDays}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow>
                    <TableCell className="text-xs font-semibold">Total ({preview.totals.staff})</TableCell>
                    <TableCell className="text-xs text-right">{bdt(preview.totals.gross)}</TableCell>
                    <TableCell className="text-xs text-right">{bdt(preview.totals.deductions)}</TableCell>
                    <TableCell className="text-xs text-right font-semibold">{bdt(preview.totals.net)}</TableCell>
                    <TableCell />
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Month</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Net</TableHead>
              <TableHead>Staff</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.map((r) => (
              <TableRow key={idOf(r)}>
                <TableCell className="text-xs">{r.period}</TableCell>
                <TableCell>
                  <Badge variant={r.status === "paid" ? "default" : r.status === "cancelled" ? "outline" : "secondary"}>{r.status}</Badge>
                </TableCell>
                <TableCell className="text-xs text-right">{bdt(r.net)}</TableCell>
                <TableCell className="text-xs">{r.staff}</TableCell>
                <TableCell className="text-right">
                  {r.status === "draft" && (
                    <Button size="sm" variant="ghost" onClick={() => act(idOf(r), "approve")}>
                      Approve
                    </Button>
                  )}
                  {r.status === "approved" && (
                    <Button size="sm" variant="ghost" onClick={() => act(idOf(r), "pay")}>
                      Mark paid
                    </Button>
                  )}
                  {["draft", "approved"].includes(r.status) && (
                    <Button size="sm" variant="ghost" onClick={() => act(idOf(r), "cancel")}>
                      Cancel
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export default function HrPage() {
  return (
    <>
      <Header title="HR & Payroll" />
      <main className="mx-auto w-full max-w-[1600px] p-4 sm:p-6 animate-in-page">
        <ModuleTabs
          tabs={[
            {
              key: "leave",
              label: "Leave requests",
              content: (
                <ResourceManager
                  endpoint="/hr/leave-requests"
                  title="Leave request"
                  readOnly
                  columns={[
                    { key: "staffName", label: "Staff" },
                    { key: "leaveType", label: "Type" },
                    { key: "from", label: "From" },
                    { key: "to", label: "To" },
                    { key: "days", label: "Days" },
                    { key: "reason", label: "Reason" },
                    { key: "status", label: "Status", render: (r) => <Badge variant={r.status === "approved" ? "default" : r.status === "pending" ? "secondary" : "outline"}>{r.status}</Badge> },
                  ]}
                  fields={[]}
                  rowActions={(r, reload) =>
                    r.status === "pending" && (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => mApi.post(`/hr/leave-requests/${idOf(r)}/decide`, { decision: "approved" }).then(reload).catch((e) => toast.error(errMsg(e)))}>
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            const note = prompt("Reason for rejecting");
                            if (note !== null) await mApi.post(`/hr/leave-requests/${idOf(r)}/decide`, { decision: "rejected", note }).then(reload).catch((e) => toast.error(errMsg(e)));
                          }}
                        >
                          Reject
                        </Button>
                      </>
                    )
                  }
                />
              ),
            },
            { key: "attendance", label: "Staff attendance", content: <StaffAttendance /> },
            {
              key: "types",
              label: "Leave types",
              content: (
                <ResourceManager
                  endpoint="/hr/leave-types"
                  title="Leave type"
                  invalidates="leaveTypes"
                  columns={[
                    { key: "code", label: "Code" },
                    { key: "name", label: "Name" },
                    { key: "daysPerYear", label: "Days / year" },
                    { key: "paid", label: "Paid" },
                  ]}
                  fields={[
                    { key: "name", label: "Name", required: true, placeholder: "Casual leave" },
                    { key: "code", label: "Code", required: true, placeholder: "CL" },
                    { key: "daysPerYear", label: "Days per year", type: "number", required: true },
                    { key: "paid", label: "Paid leave", type: "checkbox" },
                  ]}
                  defaults={{ paid: true }}
                />
              ),
            },
            {
              key: "salary",
              label: "Salary structures",
              content: (
                <ResourceManager
                  endpoint="/hr/salary-structures"
                  title="Salary structure"
                  columns={[
                    { key: "staffId", label: "Staff" },
                    { key: "basic", label: "Basic", render: (r) => bdt(r.basic) },
                    { key: "allowances", label: "Allowances", render: (r) => (r.allowances || []).map((a: any) => `${a.name} ${a.kind === "percent_of_basic" ? a.amount + "%" : bdt(a.amount)}`).join(", ") },
                    { key: "deductions", label: "Deductions", render: (r) => (r.deductions || []).map((a: any) => `${a.name} ${bdt(a.amount)}`).join(", ") },
                    { key: "isActive", label: "Active" },
                  ]}
                  fields={[
                    { key: "staffId", label: "Staff", type: "select", required: true, options: OPTIONS.staff },
                    { key: "basic", label: "Basic salary", type: "number", required: true },
                    { key: "allowances", label: "Allowances", type: "json", help: 'e.g. [{"name":"House rent","amount":50,"kind":"percent_of_basic"},{"name":"Medical","amount":1500}]' },
                    { key: "deductions", label: "Deductions", type: "json", help: 'e.g. [{"name":"Provident fund","amount":1000}]' },
                    { key: "effectiveFrom", label: "Effective from", type: "date", required: true },
                    { key: "mfsNumber", label: "bKash/Nagad number" },
                    { key: "bankAccount", label: "Bank account" },
                    { key: "isActive", label: "Active", type: "checkbox" },
                  ]}
                  defaults={{ isActive: true, allowances: [], deductions: [], effectiveFrom: ymd() }}
                />
              ),
            },
            { key: "payroll", label: "Payroll", content: <Payroll /> },
          ]}
        />
      </main>
    </>
  );
}
