"use client";

import { useState } from "react";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ResourceManager } from "@/components/modules/ResourceManager";
import { errMsg, mApi } from "@/lib/moduleApi";
import { toast } from "@/lib/toast";

/** Two-step CSV import: validate every row first, then commit once with no errors. */
export default function ImportPage() {
  const [result, setResult] = useState<any>(null);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);

  const onFile = async (file: File) => {
    if (file.size > 4 * 1024 * 1024) return toast.error("File is larger than 4 MB");
    setFileName(file.name);
    setBusy(true);
    try {
      const csv = await file.text();
      const r = await mApi.post("/imports/students/validate", { csv, fileName: file.name });
      setResult(r.data);
      if (r.data.errorCount) toast.error(`${r.data.errorCount} problem(s) found — fix the file and upload again`);
      else toast.success(`${r.data.totalRows} rows look good`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    if (!confirm(`Create ${result.totalRows} students now?`)) return;
    setBusy(true);
    try {
      const r = await mApi.post("/imports/students/commit", { jobId: result.jobId });
      toast.success(`Created ${r.data.created} students${r.data.failures.length ? `, ${r.data.failures.length} failed` : ""}`);
      setResult(null);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Header title="Import students" />
      <main className="mx-auto w-full max-w-[1600px] space-y-5 p-4 sm:p-6 animate-in-page">
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle className="text-sm">Upload a CSV (Excel → Save As → CSV UTF-8)</CardTitle>
            <p className="text-xs text-muted-foreground">Class names must match existing classes exactly. Guardians are matched by mobile number, so siblings share one guardian. Plan limits and class capacity are checked before anything is created.</p>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <Button size="sm" variant="outline" onClick={() => mApi.open("/imports/students/template", "students-import-template.csv").catch((e) => toast.error(errMsg(e)))}>
              Download template
            </Button>
            <input type="file" accept=".csv,text/csv" disabled={busy} onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} className="text-sm" />
            {fileName && <span className="text-xs text-muted-foreground">{fileName}</span>}
          </CardContent>
        </Card>

        {result && (
          <Card className="shadow-none">
            <CardHeader>
              <CardTitle className="text-sm">
                {result.totalRows} rows · {result.errorCount} problem(s)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {result.errorCount > 0 ? (
                <div className="rounded-md border max-h-80 overflow-y-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Row</TableHead>
                        <TableHead>Column</TableHead>
                        <TableHead>Problem</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {result.errors.map((e: any, i: number) => (
                        <TableRow key={i}>
                          <TableCell className="text-xs">{e.row || "file"}</TableCell>
                          <TableCell className="text-xs">{e.field}</TableCell>
                          <TableCell className="text-xs">{e.message}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground">Preview of the first rows:</p>
                  <div className="rounded-md border text-xs divide-y">
                    {result.preview.map((r: any) => (
                      <div key={r.rowNo} className="px-3 py-1.5">
                        {r.rowNo}. {r.firstName} {r.lastName} — {r.className || r.batchCode} {r.guardianPhone && `· guardian ${r.guardianName} ${r.guardianPhone}`}
                      </div>
                    ))}
                  </div>
                  <Button onClick={commit} disabled={busy}>
                    Import {result.totalRows} students
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        )}

        <ResourceManager
          endpoint="/imports/jobs"
          title="Import history"
          readOnly
          columns={[
            { key: "createdAt", label: "When", render: (r) => new Date(r.createdAt).toLocaleString() },
            { key: "fileName", label: "File" },
            { key: "totalRows", label: "Rows" },
            { key: "createdCount", label: "Created" },
            { key: "status", label: "Status" },
          ]}
          fields={[]}
        />
      </main>
    </>
  );
}
