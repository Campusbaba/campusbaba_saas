"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ModuleTabs, ResourceManager } from "@/components/modules/ResourceManager";
import { OPTIONS, errMsg, idOf, mApi, type Option } from "@/lib/moduleApi";
import { toast } from "@/lib/toast";

function PromotionWizard() {
  const [classes, setClasses] = useState<Option[]>([]);
  const [years, setYears] = useState<Option[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [year, setYear] = useState("");
  const [graduate, setGraduate] = useState(false);
  const [pass, setPass] = useState(33);
  const [rows, setRows] = useState<any[]>([]);
  const [retain, setRetain] = useState<Set<string>>(new Set());
  const [summary, setSummary] = useState<any>(null);

  useEffect(() => {
    OPTIONS.classes().then(setClasses);
    OPTIONS.years().then(setYears);
  }, []);

  const preview = async () => {
    if (!from) return toast.error("Choose the class to promote from");
    try {
      const data = await mApi.get("/academics/promotions/preview", { fromClassRoomId: from, passPercent: pass });
      setRows(data);
      setRetain(new Set(data.filter((r: any) => r.suggestion === "retain").map((r: any) => r.studentId)));
      setSummary(null);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const run = async (dryRun: boolean) => {
    try {
      const res = await mApi.post("/academics/promotions", { fromClassRoomId: from, toClassRoomId: graduate ? undefined : to, toAcademicYearId: year, graduate, retainStudentIds: Array.from(retain), dryRun });
      setSummary(res.data);
      if (!dryRun) {
        toast.success(`Promoted ${res.data.promoted}, graduated ${res.data.graduated}, retained ${res.data.retained}`);
        setRows([]);
      }
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const sel = (label: string, value: string, set: (v: string) => void, options: Option[]) => (
    <label className="grid gap-1 text-xs">
      {label}
      <select className="h-9 rounded-md border bg-background px-2 text-sm" value={value} onChange={(e) => set(e.target.value)}>
        <option value="">—</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle className="text-sm">Year-end promotion</CardTitle>
        <p className="text-xs text-muted-foreground">Preview suggestions from published results, untick anyone to retain, dry-run, then promote. Every move is recorded in the student&apos;s enrollment history.</p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
          {sel("From class", from, setFrom, classes)}
          {sel("Target session", year, setYear, years)}
          {!graduate && sel("To class", to, setTo, classes)}
          <label className="grid gap-1 text-xs">
            Pass mark %
            <input type="number" className="h-9 rounded-md border bg-background px-2 text-sm" value={pass} onChange={(e) => setPass(Number(e.target.value))} />
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={graduate} onChange={(e) => setGraduate(e.target.checked)} /> Graduate (final class)
          </label>
        </div>
        <Button size="sm" variant="outline" onClick={preview}>
          Preview students
        </Button>
        {rows.length > 0 && (
          <div className="rounded-md border divide-y">
            {rows.map((r) => (
              <label key={r.studentId} className="flex items-center justify-between px-3 py-2 text-xs">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={!retain.has(r.studentId)}
                    onChange={(e) => {
                      const n = new Set(retain);
                      e.target.checked ? n.delete(r.studentId) : n.add(r.studentId);
                      setRetain(n);
                    }}
                  />
                  {r.name} <span className="text-muted-foreground">{r.code}</span>
                </span>
                <span className="flex items-center gap-2">
                  {r.averagePercent === null ? "no results" : `${r.averagePercent}%`}
                  <Badge variant={r.suggestion === "promote" ? "default" : r.suggestion === "retain" ? "destructive" : "secondary"}>{r.suggestion}</Badge>
                </span>
              </label>
            ))}
          </div>
        )}
        {rows.length > 0 && (
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => run(true)} disabled={!year}>
              Dry run
            </Button>
            <Button size="sm" onClick={() => confirm("Promote now?") && run(false)} disabled={!year || (!graduate && !to)}>
              Promote
            </Button>
          </div>
        )}
        {summary && <p className="text-xs">Result: {JSON.stringify(summary)}</p>}
      </CardContent>
    </Card>
  );
}

export default function AcademicsPage() {
  return (
    <>
      <Header title="Academics" />
      <main className="mx-auto w-full max-w-[1600px] p-4 sm:p-6 animate-in-page">
        <ModuleTabs
          tabs={[
            {
              key: "years",
              label: "Academic years",
              content: (
                <ResourceManager
                  endpoint="/academics/academic-years"
                  title="Academic year"
                  invalidates="years"
                  columns={[
                    { key: "name", label: "Name" },
                    { key: "startDate", label: "Start", render: (r) => String(r.startDate || "").slice(0, 10) },
                    { key: "endDate", label: "End", render: (r) => String(r.endDate || "").slice(0, 10) },
                    { key: "isCurrent", label: "Current", render: (r) => (r.isCurrent ? <Badge>Current</Badge> : "") },
                  ]}
                  fields={[
                    { key: "name", label: "Name", required: true, placeholder: "2027" },
                    { key: "startDate", label: "Start date", type: "date", required: true },
                    { key: "endDate", label: "End date", type: "date", required: true },
                    { key: "isCurrent", label: "Current session", type: "checkbox" },
                  ]}
                  rowActions={(r, reload) =>
                    !r.isCurrent && (
                      <Button size="sm" variant="ghost" onClick={() => mApi.post(`/academics/academic-years/${idOf(r)}/activate`).then(reload).catch((e) => toast.error(errMsg(e)))}>
                        Make current
                      </Button>
                    )
                  }
                />
              ),
            },
            {
              key: "levels",
              label: "Class levels",
              content: (
                <ResourceManager
                  endpoint="/academics/class-levels"
                  title="Class level"
                  invalidates="classLevels"
                  columns={[
                    { key: "name", label: "Name" },
                    { key: "numericLevel", label: "Level" },
                    { key: "sortOrder", label: "Order" },
                  ]}
                  fields={[
                    { key: "name", label: "Name", required: true, placeholder: "Class 6" },
                    { key: "numericLevel", label: "Numeric level (0–20)", type: "number" },
                    { key: "sortOrder", label: "Sort order", type: "number" },
                  ]}
                />
              ),
            },
            {
              key: "shifts",
              label: "Shifts",
              content: (
                <ResourceManager
                  endpoint="/academics/shifts"
                  title="Shift"
                  columns={[
                    { key: "name", label: "Name" },
                    { key: "startsAt", label: "Starts" },
                    { key: "endsAt", label: "Ends" },
                  ]}
                  fields={[
                    { key: "name", label: "Name", required: true, placeholder: "Morning" },
                    { key: "startsAt", label: "Starts", type: "time", required: true },
                    { key: "endsAt", label: "Ends", type: "time", required: true },
                  ]}
                />
              ),
            },
            {
              key: "subjects",
              label: "Subjects",
              content: (
                <ResourceManager
                  endpoint="/academics/subjects"
                  title="Subject"
                  invalidates="subjects"
                  columns={[
                    { key: "code", label: "Code" },
                    { key: "name", label: "Name" },
                    { key: "fullMarks", label: "Full" },
                    { key: "passMarks", label: "Pass" },
                  ]}
                  fields={[
                    { key: "name", label: "Name", required: true },
                    { key: "code", label: "Code", required: true },
                    { key: "classLevelId", label: "Class level", type: "select", options: OPTIONS.classLevels },
                    { key: "fullMarks", label: "Full marks", type: "number", required: true },
                    { key: "passMarks", label: "Pass marks", type: "number", required: true },
                    { key: "isOptional", label: "Optional / 4th subject", type: "checkbox" },
                  ]}
                />
              ),
            },
            {
              key: "allocations",
              label: "Subject teachers",
              content: (
                <ResourceManager
                  endpoint="/academics/subject-allocations"
                  title="Subject teacher"
                  columns={[
                    { key: "classRoomId", label: "Class" },
                    { key: "subjectId", label: "Subject" },
                    { key: "teacherId", label: "Teacher" },
                  ]}
                  fields={[
                    { key: "classRoomId", label: "Class", type: "select", required: true, options: OPTIONS.classes },
                    { key: "subjectId", label: "Subject", type: "select", required: true, options: OPTIONS.subjects },
                    { key: "teacherId", label: "Teacher", type: "select", required: true, options: OPTIONS.teachers },
                    { key: "academicYearId", label: "Session", type: "select", options: OPTIONS.years },
                  ]}
                />
              ),
            },
            { key: "promotion", label: "Promotion", content: <PromotionWizard /> },
          ]}
        />
      </main>
    </>
  );
}
