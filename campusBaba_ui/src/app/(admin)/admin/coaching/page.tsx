"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ModuleTabs, ResourceManager } from "@/components/modules/ResourceManager";
import { OPTIONS, bdt, errMsg, idOf, mApi, ymd } from "@/lib/moduleApi";
import { toast } from "@/lib/toast";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function Timetable() {
  const [days, setDays] = useState<any[]>([]);
  useEffect(() => {
    mApi.get("/coaching/timetable").then(setDays).catch((e) => toast.error(errMsg(e)));
  }, []);
  return (
    <div className="grid grid-cols-1 md:grid-cols-7 gap-2">
      {days.map((d) => (
        <div key={d.dayOfWeek} className="rounded-md border p-2 space-y-1.5">
          <div className="text-xs font-semibold">{DAYS[d.dayOfWeek]}</div>
          {d.slots.map((s: any) => (
            <div key={idOf(s)} className="rounded bg-muted px-2 py-1 text-[11px]">
              <div className="font-medium">
                {s.startsAt}–{s.endsAt}
              </div>
              <div>{s.batchName}</div>
              {s.room && <div className="text-muted-foreground">{s.room}</div>}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function Payables() {
  const [period, setPeriod] = useState(ymd().slice(0, 7));
  const [key, setKey] = useState(0);
  const generate = async (dryRun: boolean) => {
    try {
      const r = await mApi.post("/coaching/payables/generate", { period, dryRun });
      toast.success(dryRun ? `Would create ${r.data.lines.length} payable(s), total ${bdt(r.data.total)}` : `Created ${r.data.created} payable(s), total ${bdt(r.data.total)}`);
      if (!dryRun) setKey((k) => k + 1);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  return (
    <div className="space-y-3">
      <div className="flex items-end gap-2">
        <label className="grid gap-1 text-xs">
          Month
          <Input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
        </label>
        <Button size="sm" variant="outline" onClick={() => generate(true)}>
          Preview
        </Button>
        <Button size="sm" onClick={() => generate(false)}>
          Generate
        </Button>
      </div>
      <ResourceManager
        key={key}
        endpoint="/coaching/payables"
        title="Teacher payable"
        readOnly
        filters={{ period }}
        columns={[
          { key: "teacherId", label: "Teacher" },
          { key: "basis", label: "Basis" },
          { key: "amount", label: "Amount", render: (r) => bdt(r.amount) },
          { key: "status", label: "Status", render: (r) => <Badge variant={r.status === "paid" ? "default" : "secondary"}>{r.status}</Badge> },
        ]}
        fields={[{ key: "teacherId", label: "Teacher", type: "select", options: OPTIONS.teachers }]}
        rowActions={(r, reload) => (
          <>
            {r.status === "pending" && (
              <Button size="sm" variant="ghost" onClick={() => mApi.post(`/coaching/payables/${idOf(r)}/approve`).then(reload).catch((e) => toast.error(errMsg(e)))}>
                Approve
              </Button>
            )}
            {r.status === "approved" && (
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  const reference = prompt("Payment reference (bKash TrxID / cheque no.)") ?? undefined;
                  await mApi.post(`/coaching/payables/${idOf(r)}/pay`, { method: "cash", reference }).then(reload).catch((e) => toast.error(errMsg(e)));
                }}
              >
                Pay
              </Button>
            )}
          </>
        )}
      />
    </div>
  );
}

export default function CoachingPage() {
  return (
    <>
      <Header title="Coaching operations" />
      <main className="mx-auto w-full max-w-[1600px] p-4 sm:p-6 animate-in-page">
        <ModuleTabs
          tabs={[
            {
              key: "batches",
              label: "Batches",
              content: (
                <ResourceManager
                  endpoint="/coaching/batches"
                  title="Batch"
                  invalidates="batches"
                  columns={[
                    { key: "batchCode", label: "Code" },
                    { key: "name", label: "Name" },
                    { key: "teacherId", label: "Teacher" },
                    { key: "capacity", label: "Seats", render: (r) => `${r.activeCount}/${r.capacity}` },
                    { key: "monthlyFee", label: "Fee", render: (r) => bdt(r.monthlyFee ?? r.monthly_fee) },
                    { key: "status", label: "Status" },
                  ]}
                  fields={[
                    { key: "name", label: "Name", required: true },
                    { key: "batchCode", label: "Code", required: true },
                    { key: "teacherId", label: "Main teacher", type: "select", options: OPTIONS.teachers },
                    { key: "capacity", label: "Seats", type: "number", required: true },
                    { key: "monthlyFee", label: "Monthly fee", type: "number" },
                    { key: "room", label: "Room" },
                    { key: "startDate", label: "Starts", type: "date" },
                    { key: "endDate", label: "Ends", type: "date" },
                    { key: "admissionOpen", label: "Open for admission", type: "checkbox" },
                    { key: "status", label: "Status", type: "select", options: ["active", "completed", "archived"].map((v) => ({ value: v, label: v })) },
                  ]}
                  defaults={{ admissionOpen: true, status: "active" }}
                />
              ),
            },
            {
              key: "schedules",
              label: "Class schedule",
              content: (
                <ResourceManager
                  endpoint="/coaching/schedules"
                  title="Schedule slot"
                  description="Teacher, room and batch double-bookings are rejected automatically."
                  columns={[
                    { key: "batchId", label: "Batch" },
                    { key: "dayOfWeek", label: "Day", render: (r) => DAYS[r.dayOfWeek] },
                    { key: "startsAt", label: "From" },
                    { key: "endsAt", label: "To" },
                    { key: "teacherId", label: "Teacher" },
                    { key: "room", label: "Room" },
                  ]}
                  fields={[
                    { key: "batchId", label: "Batch", type: "select", required: true, options: OPTIONS.batches },
                    { key: "dayOfWeek", label: "Day", type: "select", required: true, options: DAYS.map((d, i) => ({ value: String(i), label: d })) },
                    { key: "startsAt", label: "From", type: "time", required: true },
                    { key: "endsAt", label: "To", type: "time", required: true },
                    { key: "teacherId", label: "Teacher (default: batch teacher)", type: "select", options: OPTIONS.teachers },
                    { key: "room", label: "Room" },
                  ]}
                />
              ),
            },
            { key: "timetable", label: "Weekly timetable", content: <Timetable /> },
            {
              key: "rules",
              label: "Teacher pay rules",
              content: (
                <ResourceManager
                  endpoint="/coaching/remuneration-rules"
                  title="Pay rule"
                  columns={[
                    { key: "teacherId", label: "Teacher" },
                    { key: "batchId", label: "Batch" },
                    { key: "kind", label: "Kind", render: (r) => String(r.kind).replace(/_/g, " ") },
                    { key: "amount", label: "Amount" },
                  ]}
                  fields={[
                    { key: "teacherId", label: "Teacher", type: "select", required: true, options: OPTIONS.teachers },
                    { key: "batchId", label: "Batch", type: "select", options: OPTIONS.batches },
                    {
                      key: "kind",
                      label: "Kind",
                      type: "select",
                      required: true,
                      options: [
                        { value: "per_class", label: "Per scheduled class" },
                        { value: "per_student", label: "Per active student" },
                        { value: "percent_of_collection", label: "% of batch fee collection" },
                        { value: "fixed_monthly", label: "Fixed monthly" },
                      ],
                    },
                    { key: "amount", label: "Amount (৳ or %)", type: "number", required: true },
                    { key: "isActive", label: "Active", type: "checkbox" },
                  ]}
                  defaults={{ isActive: true }}
                />
              ),
            },
            { key: "payables", label: "Teacher payables", content: <Payables /> },
            {
              key: "packages",
              label: "Course packages",
              content: (
                <ResourceManager
                  endpoint="/coaching/packages"
                  title="Package"
                  columns={[
                    { key: "name", label: "Name" },
                    { key: "price", label: "Price", render: (r) => bdt(r.price) },
                    { key: "durationMonths", label: "Months" },
                    { key: "installments", label: "Installments" },
                  ]}
                  fields={[
                    { key: "name", label: "Name", required: true },
                    { key: "batchIds", label: "Batch IDs", type: "json", required: true, help: '["<batch id>", "<batch id>"]' },
                    { key: "price", label: "Price", type: "number", required: true },
                    { key: "durationMonths", label: "Duration (months)", type: "number", required: true },
                    { key: "installments", label: "Installments", type: "number" },
                    { key: "isActive", label: "Active", type: "checkbox" },
                  ]}
                  defaults={{ installments: 1, isActive: true }}
                />
              ),
            },
          ]}
        />
      </main>
    </>
  );
}
