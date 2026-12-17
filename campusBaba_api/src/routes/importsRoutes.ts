import { Router } from "express";
import { z } from "zod";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS as P } from "../domain/rbac/Permissions";
import { AppError } from "../middlewares/errorHandler";
import { db, h, parse, audit, id, paginate, tenantKey } from "../http/moduleKit";
import { parseCsv, toCsv } from "../shared/csv";
import { admitStudent, activeStudentCount } from "../application/modules/students";
import { normalizeBdMsisdn } from "../domain/sms/BtrcSmsPolicy";
import { container } from "../composition/container";

/**
 * Bulk onboarding from CSV/Excel exports. Two steps so nothing is half-imported:
 *   1. POST /students/validate {csv} → every row checked (class exists, capacity, phone, dates,
 *      duplicates, plan quota); stored as an import job with per-row errors.
 *   2. POST /students/commit {jobId} → only a job with zero errors can be committed, once.
 */
const router = Router();

export const STUDENT_COLUMNS = [
  "firstName", "lastName", "gender", "dateOfBirth", "className", "rollNumber", "phone", "email", "address",
  "guardianName", "guardianPhone", "guardianRelation", "fatherName", "motherName", "batchCode",
] as const;

router.get("/students/template", authorize(P.IMPORT_RUN), h((_req, res) => {
  const sample = {
    firstName: "Ayesha", lastName: "Rahman", gender: "female", dateOfBirth: "2014-03-21", className: "Class 6 - A",
    rollNumber: "12", phone: "", email: "", address: "Mirpur, Dhaka", guardianName: "Karim Rahman",
    guardianPhone: "01711000000", guardianRelation: "father", fatherName: "Karim Rahman", motherName: "Salma Begum", batchCode: "",
  };
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="students-import-template.csv"');
  res.send(`﻿${toCsv([...STUDENT_COLUMNS], [sample])}`);
}));

const rowSchema = z.object({
  firstName: z.string().trim().min(1, "required").max(100),
  lastName: z.string().trim().max(100).optional().default(""),
  gender: z.preprocess((v) => (v === "" || v == null ? undefined : String(v).toLowerCase()), z.enum(["male", "female", "other"]).optional()),
  dateOfBirth: z.preprocess((v) => (v === "" ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").optional()),
  className: z.string().trim().optional().default(""),
  rollNumber: z.string().trim().max(20).optional().default(""),
  phone: z.string().trim().optional().default(""),
  email: z.preprocess((v) => (v === "" ? undefined : v), z.string().email("invalid email").optional()),
  address: z.string().trim().max(300).optional().default(""),
  guardianName: z.string().trim().max(150).optional().default(""),
  guardianPhone: z.string().trim().optional().default(""),
  guardianRelation: z.string().trim().max(30).optional().default(""),
  fatherName: z.string().trim().max(150).optional().default(""),
  motherName: z.string().trim().max(150).optional().default(""),
  batchCode: z.string().trim().optional().default(""),
});

router.post("/students/validate", authorize(P.IMPORT_RUN), h(async (req, res) => {
  const body = parse(z.object({ csv: z.string().min(1).max(5_000_000), fileName: z.string().max(200).optional() }), req.body);
  let parsed;
  try {
    parsed = parseCsv(body.csv, { maxRows: 5000 });
  } catch (e: any) {
    throw new AppError(400, e.message);
  }
  // Headers arrive lower-cased (parseCsv); accept firstName / first_name / "First Name".
  const canonical = new Map(STUDENT_COLUMNS.map((c) => [c.toLowerCase(), c as string]));
  const keyOf = (h: string) => canonical.get(h.replace(/_/g, "")) || h;
  parsed = {
    headers: parsed.headers.map(keyOf),
    rows: parsed.rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [keyOf(k), v]))),
  };
  const missing = ["firstName"].filter((c) => !parsed.headers.includes(c));
  if (missing.length) throw new AppError(400, `Missing column(s): ${missing.join(", ")}. Download the template for the expected headers.`);
  if (!parsed.rows.length) throw new AppError(400, "The file has no data rows");

  const classes = db.all<any>("class_sections");
  const byName = new Map(classes.map((c) => [String(c.name).trim().toLowerCase(), c]));
  const batches = db.all<any>("coaching_batches");
  const byCode = new Map(batches.map((b) => [String(b.batchCode ?? b.batch_code ?? "").toLowerCase(), b]));
  const seats = new Map(classes.map((c) => [c.id, Number(c.capacity || 0) ? Number(c.capacity) - Number(c.currentEnrollment || 0) : Infinity]));
  const rolls = new Set(db.all<any>("students", (s) => s.rollNumber && s.classRoomId && (s.status || "active") === "active").map((s) => `${s.classRoomId}|${String(s.rollNumber).toLowerCase()}`));
  const seen = new Set<string>();
  const errors: Array<{ row: number; field: string; message: string }> = [];
  const rows: any[] = [];

  parsed.rows.forEach((raw, i) => {
    const rowNo = i + 2; // header is line 1
    const r = rowSchema.safeParse(raw);
    if (!r.success) {
      for (const iss of r.error.issues) errors.push({ row: rowNo, field: String(iss.path[0] || "row"), message: iss.message });
      return;
    }
    const v = r.data;
    const out: any = { ...v, rowNo };
    if (v.className) {
      const c = byName.get(v.className.toLowerCase());
      if (!c) errors.push({ row: rowNo, field: "className", message: `No class named '${v.className}'` });
      else {
        out.classRoomId = c.id;
        const left = seats.get(c.id)!;
        if (left <= 0) errors.push({ row: rowNo, field: "className", message: `Class '${c.name}' has no free seats` });
        seats.set(c.id, left - 1);
        if (v.rollNumber) {
          const k = `${c.id}|${v.rollNumber.toLowerCase()}`;
          if (rolls.has(k)) errors.push({ row: rowNo, field: "rollNumber", message: `Roll ${v.rollNumber} is already taken in ${c.name}` });
          rolls.add(k);
        }
      }
    }
    if (v.batchCode) {
      const b = byCode.get(v.batchCode.toLowerCase());
      if (!b) errors.push({ row: rowNo, field: "batchCode", message: `No batch with code '${v.batchCode}'` });
      else out.batchId = b.id;
    }
    if (!out.classRoomId && !out.batchId) errors.push({ row: rowNo, field: "className", message: "className or batchCode is required" });
    if (v.phone && !normalizeBdMsisdn(v.phone)) errors.push({ row: rowNo, field: "phone", message: "invalid Bangladeshi mobile number" });
    if (v.guardianPhone && !normalizeBdMsisdn(v.guardianPhone)) errors.push({ row: rowNo, field: "guardianPhone", message: "invalid Bangladeshi mobile number" });
    if (v.guardianPhone && !v.guardianName) errors.push({ row: rowNo, field: "guardianName", message: "required when guardianPhone is given" });
    const dupKey = `${v.firstName} ${v.lastName}|${v.dateOfBirth || ""}|${normalizeBdMsisdn(v.guardianPhone) || ""}`.toLowerCase();
    if (seen.has(dupKey)) errors.push({ row: rowNo, field: "row", message: "Duplicate of an earlier row" });
    seen.add(dupKey);
    rows.push(out);
  });

  const tenant = container.platformSaas.getTenant(tenantKey(req));
  const limit = tenant?.maxStudents ?? -1;
  if (limit !== -1 && activeStudentCount() + parsed.rows.length > limit) {
    errors.push({ row: 0, field: "file", message: `Importing ${parsed.rows.length} students would exceed the plan limit of ${limit} active students` });
  }

  const job = db.insert("import_jobs", {
    kind: "students",
    fileName: body.fileName || null,
    status: errors.length ? "invalid" : "validated",
    totalRows: parsed.rows.length,
    errorCount: errors.length,
    errors: errors.slice(0, 1000),
    rows: errors.length ? [] : rows,
    createdBy: req.user?.id || null,
  });
  res.json({
    success: true,
    data: { jobId: job.id, status: job.status, totalRows: parsed.rows.length, errorCount: errors.length, errors: errors.slice(0, 200), preview: rows.slice(0, 20) },
  });
}));

router.post("/students/commit", authorize(P.IMPORT_RUN), h(async (req, res) => {
  const { jobId } = parse(z.object({ jobId: id }), req.body);
  const job = db.must<any>("import_jobs", jobId, "Import job");
  if (job.status === "committed") throw new AppError(409, "This import was already committed");
  if (job.status !== "validated") throw new AppError(409, "Fix the errors and validate the file again before committing");
  db.update("import_jobs", job.id, { status: "committing", startedAt: new Date() });
  const created: string[] = [];
  const failures: Array<{ row: number; message: string }> = [];
  for (const r of job.rows || []) {
    try {
      const out = await admitStudent(tenantKey(req), {
        firstName: r.firstName,
        lastName: r.lastName,
        gender: r.gender,
        dateOfBirth: r.dateOfBirth,
        phone: r.phone || undefined,
        email: r.email,
        address: r.address || undefined,
        classRoomId: r.classRoomId,
        rollNumber: r.rollNumber || undefined,
        batchId: r.batchId,
        guardian: r.guardianPhone ? { firstName: r.guardianName, phone: r.guardianPhone, relation: r.guardianRelation || undefined } : undefined,
        extra: { fatherName: r.fatherName || null, motherName: r.motherName || null, importJobId: job.id },
      });
      created.push(out.student.id);
    } catch (e: any) {
      failures.push({ row: r.rowNo, message: e.message });
    }
  }
  const status = failures.length ? (created.length ? "partial" : "failed") : "committed";
  db.update("import_jobs", job.id, { status, createdCount: created.length, failures, finishedAt: new Date(), committedBy: req.user?.id || null, rows: [] });
  await audit(req, "students.imported", "ImportJob", job.id, { created: created.length, failed: failures.length });
  res.json({ success: true, data: { status, created: created.length, failures } });
}));

router.get("/jobs", authorize(P.IMPORT_RUN), h((req, res) => {
  const rows = db.all<any>("import_jobs").sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map(({ rows: _r, ...j }) => j);
  const p = paginate(rows, req);
  res.json({ success: true, data: p.data, pagination: p.pagination });
}));

export default router;
