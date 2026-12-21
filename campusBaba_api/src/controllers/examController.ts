import { Request, Response } from "express";
import { Exam, ExamMark, nextSequence } from "../models";
import { asyncHandler } from "../middlewares/asyncHandler";
import { AppError } from "../middlewares/errorHandler";
import { getPaginationParams, createPaginationResult } from "../utils/pagination";
import {
  resolveScope,
  assertCanTeachClass,
  assertStudentAccess,
  AccessScope,
  canTeachClass,
} from "../middlewares/accessScope";
import { container } from "../composition/container";
import { PERMISSIONS, PermissionCode } from "../domain/rbac/Permissions";
import {
  ExamResultAction,
  ExamResultStatus,
  nextExamResultStatus,
  resultStatusOf,
} from "../domain/academics/ExamResultWorkflow";
import { notifyExamResultsPublished } from "../application/modules/notifications";

const tenantOf = (req: Request) => req.tenant?.subdomain || req.resolvedTenantSlug || req.user?.tenantId || "";
const has = (req: Request, perm: PermissionCode) =>
  container.governance.hasPermission(tenantOf(req), req.user!.role, perm);

const refId = (v: any): string => (v && typeof v === "object" ? String(v._id || v.id) : String(v ?? ""));

/** Exams whose marks the caller may see (students/parents: published only). */
function visibleExamIds(scope: AccessScope, examIds?: string[]): Set<string> | null {
  if (scope.all) return null;
  const exams = container.rlsStore.findMany<any>("exams", (e) => !examIds || examIds.includes(String(e.id)));
  const out = new Set<string>();
  for (const e of exams) {
    if (scope.role === "teacher") {
      if (canTeachClass(scope, e.classRoomId)) out.add(String(e.id));
    } else if (resultStatusOf(e) === "published") {
      out.add(String(e.id));
    }
  }
  return out;
}

function scopeMarkFilter(scope: AccessScope, filter: Record<string, any>): Record<string, any> {
  if (scope.all) return filter;
  const exams = visibleExamIds(scope);
  const scoped: Record<string, any> = { ...filter };
  const allowedExamIds = Array.from(exams || []);
  scoped.examId = filter.examId
    ? allowedExamIds.includes(String(filter.examId))
      ? filter.examId
      : "__none__"
    : { $in: allowedExamIds };
  if (scope.role === "student" || scope.role === "parent") {
    const allowedStudents = Array.from(scope.studentIds);
    scoped.studentId = filter.studentId
      ? allowedStudents.includes(String(filter.studentId))
        ? filter.studentId
        : "__none__"
      : { $in: allowedStudents };
  }
  return scoped;
}

async function loadExamOr404(id: string) {
  const exam = await Exam.findById(id);
  if (!exam) throw new AppError(404, "Exam not found");
  return exam;
}

/** Marks can be written only while results are unpublished (unless the caller may edit published results). */
function assertMarksEditable(req: Request, exam: any) {
  const status = resultStatusOf(exam);
  if (status === "published" && !has(req, PERMISSIONS.MARKS_EDIT_PUBLISHED)) {
    throw new AppError(409, "Results are published. Reopen the exam before changing marks.");
  }
  if ((status === "approved" || status === "moderated") && !has(req, PERMISSIONS.MARKS_PUBLISH)) {
    throw new AppError(409, `Results are ${status}; only the exam controller can change marks now.`);
  }
}

export const createExam = asyncHandler(async (req: Request, res: Response) => {
  const scope = resolveScope(req);
  assertCanTeachClass(scope, req.body.classRoomId);
  let examId = req.body.examId;
  if (!examId) {
    const seq = await nextSequence("exam");
    examId = `EXM-${String(seq).padStart(4, "0")}`;
  }
  const { resultStatus: _ignored, ...body } = req.body;
  const exam = await Exam.create({ ...body, examId, resultStatus: "draft", createdBy: req.user?.id });

  res.status(201).json({ success: true, message: "Exam created successfully", data: exam });
});

export const getAllExams = asyncHandler(async (req: Request, res: Response) => {
  const scope = resolveScope(req);
  const { page, limit, sortBy, sortOrder } = getPaginationParams(req.query);
  const { courseId, classRoomId, examType, status, startDate, endDate, academicYearId } = req.query;

  const filter: any = {};
  if (courseId) filter.courseId = courseId;
  if (classRoomId) filter.classRoomId = classRoomId;
  if (examType) filter.examType = examType;
  if (status) filter.status = status;
  if (academicYearId) filter.academicYearId = academicYearId;
  if (startDate || endDate) {
    filter.date = {};
    if (startDate) filter.date.$gte = new Date(startDate as string);
    if (endDate) filter.date.$lte = new Date(endDate as string);
  }
  if (!scope.all && (scope.role === "student" || scope.role === "parent")) {
    const classIds = Array.from(scope.classRoomIds);
    filter.classRoomId = classRoomId
      ? classIds.includes(String(classRoomId))
        ? classRoomId
        : "__none__"
      : { $in: classIds };
  }

  const skip = (page - 1) * limit;
  const sortOptions: any = { [sortBy]: sortOrder === "asc" ? 1 : -1 };

  const [exams, total] = await Promise.all([
    Exam.find(filter)
      .populate("courseId", "name code")
      .populate("classRoomId", "name roomNumber")
      .sort(sortOptions)
      .skip(skip)
      .limit(limit)
      .lean(),
    Exam.countDocuments(filter),
  ]);

  res.status(200).json({ success: true, ...createPaginationResult(exams, total, page, limit) });
});

export const getExamById = asyncHandler(async (req: Request, res: Response) => {
  const scope = resolveScope(req);
  const exam = await Exam.findById(req.params.id)
    .populate("courseId", "name code credits")
    .populate("classRoomId", "name roomNumber departmentId");

  if (!exam) throw new AppError(404, "Exam not found");
  if (!scope.all && (scope.role === "student" || scope.role === "parent")) {
    if (!scope.classRoomIds.has(refId(exam.classRoomId))) throw new AppError(404, "Exam not found");
  }

  res.status(200).json({ success: true, data: exam });
});

export const getExamsByClassRoom = asyncHandler(async (req: Request, res: Response) => {
  const scope = resolveScope(req);
  const { classRoomId } = req.params;
  if (!scope.all && (scope.role === "student" || scope.role === "parent") && !scope.classRoomIds.has(classRoomId)) {
    throw new AppError(403, "You do not have access to this class");
  }
  const { page, limit, sortBy, sortOrder } = getPaginationParams(req.query);
  const { examType, status, startDate, endDate } = req.query;

  const filter: any = { classRoomId };
  if (examType) filter.examType = examType;
  if (status) filter.status = status;
  if (startDate || endDate) {
    filter.date = {};
    if (startDate) filter.date.$gte = new Date(startDate as string);
    if (endDate) filter.date.$lte = new Date(endDate as string);
  }

  const skip = (page - 1) * limit;
  const sortOptions: any = { [sortBy]: sortOrder === "asc" ? 1 : -1 };

  const [exams, total] = await Promise.all([
    Exam.find(filter)
      .populate("courseId", "name code")
      .populate("classRoomId", "name roomNumber")
      .sort(sortOptions)
      .skip(skip)
      .limit(limit)
      .lean(),
    Exam.countDocuments(filter),
  ]);

  res.status(200).json({ success: true, ...createPaginationResult(exams, total, page, limit) });
});

export const updateExam = asyncHandler(async (req: Request, res: Response) => {
  const scope = resolveScope(req);
  const existing = await loadExamOr404(req.params.id);
  assertCanTeachClass(scope, existing.classRoomId);
  if (req.body.classRoomId) assertCanTeachClass(scope, req.body.classRoomId);
  // Result status only changes through POST /exams/:id/workflow
  const { resultStatus: _ignored, ...patch } = req.body;
  const exam = await Exam.findByIdAndUpdate(req.params.id, patch, { new: true });

  res.status(200).json({ success: true, message: "Exam updated successfully", data: exam });
});

export const deleteExam = asyncHandler(async (req: Request, res: Response) => {
  const scope = resolveScope(req);
  const existing = await loadExamOr404(req.params.id);
  assertCanTeachClass(scope, existing.classRoomId);
  if (resultStatusOf(existing) === "published") {
    throw new AppError(409, "A published exam cannot be deleted. Reopen it first.");
  }
  const markCount = await ExamMark.countDocuments({ examId: existing.id });
  if (markCount > 0 && !scope.all) {
    throw new AppError(409, "This exam already has marks; ask an administrator to delete it.");
  }
  await Exam.findByIdAndDelete(req.params.id);
  await container.audit.record({
    tenantId: tenantOf(req),
    actorUserId: req.user?.id,
    action: "exam.deleted",
    entityType: "Exam",
    entityId: req.params.id,
    metadata: { name: existing.name, markCount },
  });

  res.status(200).json({ success: true, message: "Exam deleted successfully" });
});

/**
 * POST /exams/:id/workflow { action: submit|moderate|approve|publish|reopen }
 * draft -> submitted -> moderated -> approved -> published (-> reopened back to draft)
 */
export const transitionExamResult = asyncHandler(async (req: Request, res: Response) => {
  const scope = resolveScope(req);
  const action = String(req.body?.action || "") as ExamResultAction;
  const exam = await loadExamOr404(req.params.id);
  const from = resultStatusOf(exam);

  const required: Record<ExamResultAction, PermissionCode> = {
    submit: PERMISSIONS.MARKS_EVALUATE,
    moderate: PERMISSIONS.MARKS_PUBLISH,
    approve: PERMISSIONS.MARKS_PUBLISH,
    publish: PERMISSIONS.MARKS_PUBLISH,
    reopen: PERMISSIONS.MARKS_EDIT_PUBLISHED,
  };
  if (!required[action]) throw new AppError(400, "action must be one of submit, moderate, approve, publish, reopen");
  if (!has(req, required[action])) {
    throw new AppError(403, `Forbidden: role '${req.user!.role}' cannot ${action} results`);
  }
  if (action === "submit") assertCanTeachClass(scope, exam.classRoomId);

  let to: ExamResultStatus;
  try {
    to = nextExamResultStatus(from, action);
  } catch (e: any) {
    throw new AppError(409, e.message);
  }

  const history = Array.isArray(exam.resultHistory) ? exam.resultHistory : [];
  const updated = await Exam.findByIdAndUpdate(exam.id, {
    resultStatus: to,
    resultHistory: [...history, { from, to, action, by: req.user!.id, at: new Date(), note: req.body?.note || "" }],
    ...(to === "published" ? { resultPublishedAt: new Date() } : {}),
  });

  await container.audit.record({
    tenantId: tenantOf(req),
    actorUserId: req.user?.id,
    action: `exam.results.${action}`,
    entityType: "Exam",
    entityId: exam.id,
    metadata: { from, to },
  });

  let notified = 0;
  if (to === "published" && req.body?.notifyGuardians !== false) {
    notified = await notifyExamResultsPublished(tenantOf(req), exam.id);
  }

  res.status(200).json({ success: true, message: `Results ${to}`, data: { exam: updated, notified } });
});

// ─── Exam Marks ──────────────────────────────────────────────────────────────

export const createExamMark = asyncHandler(async (req: Request, res: Response) => {
  const scope = resolveScope(req);
  const exam = await loadExamOr404(req.body.examId);
  assertCanTeachClass(scope, exam.classRoomId);
  assertMarksEditable(req, exam);
  if (!scope.all) assertStudentAccess(scope, req.body.studentId);

  const duplicate = await ExamMark.findOne({ examId: exam.id, studentId: req.body.studentId });
  if (duplicate) throw new AppError(409, "Marks for this student and exam already exist; update them instead.");

  const examMark = await ExamMark.create({ ...req.body, evaluatedBy: req.user?.id, evaluatedAt: new Date() });
  res.status(201).json({ success: true, message: "Exam mark created successfully", data: examMark });
});

export const getAllExamMarks = asyncHandler(async (req: Request, res: Response) => {
  const scope = resolveScope(req);
  const { page, limit, sortBy, sortOrder } = getPaginationParams(req.query);
  const { examId, studentId, status } = req.query;

  let filter: any = {};
  if (examId) filter.examId = examId;
  if (studentId) filter.studentId = studentId;
  if (status) filter.status = status;
  filter = scopeMarkFilter(scope, filter);

  const skip = (page - 1) * limit;
  const sortOptions: any = { [sortBy]: sortOrder === "asc" ? 1 : -1 };

  const [examMarks, total] = await Promise.all([
    ExamMark.find(filter)
      .populate("examId", "name examType totalMarks passingMarks resultStatus")
      .populate("studentId", "firstName lastName studentId")
      .populate("evaluatedBy", "email role")
      .sort(sortOptions)
      .skip(skip)
      .limit(limit)
      .lean(),
    ExamMark.countDocuments(filter),
  ]);

  res.status(200).json({ success: true, ...createPaginationResult(examMarks, total, page, limit) });
});

export const getExamMarkById = asyncHandler(async (req: Request, res: Response) => {
  const scope = resolveScope(req);
  const raw = await ExamMark.findById(req.params.id);
  if (!raw) throw new AppError(404, "Exam mark not found");
  if (!scope.all) {
    const visible = visibleExamIds(scope, [String(raw.examId)]);
    const studentOk = scope.role === "teacher" || scope.studentIds.has(String(raw.studentId));
    if (!visible?.has(String(raw.examId)) || !studentOk) throw new AppError(404, "Exam mark not found");
  }
  const examMark = await ExamMark.findById(req.params.id)
    .populate("examId", "name examType totalMarks passingMarks date resultStatus")
    .populate("studentId", "firstName lastName studentId")
    .populate("evaluatedBy", "email role");

  res.status(200).json({ success: true, data: examMark });
});

export const updateExamMark = asyncHandler(async (req: Request, res: Response) => {
  const scope = resolveScope(req);
  const existing = await ExamMark.findById(req.params.id);
  if (!existing) throw new AppError(404, "Exam mark not found");
  const exam = await loadExamOr404(String(existing.examId));
  assertCanTeachClass(scope, exam.classRoomId);
  assertMarksEditable(req, exam);
  const { examId: _e, studentId: _s, ...patch } = req.body; // a mark can't be moved to another exam/student

  const history = Array.isArray(existing.changeHistory) ? existing.changeHistory : [];
  const examMark = await ExamMark.findByIdAndUpdate(req.params.id, {
    ...patch,
    evaluatedBy: req.user?.id,
    changeHistory: [
      ...history,
      { at: new Date(), by: req.user?.id, before: { marksObtained: existing.marksObtained }, after: { marksObtained: patch.marksObtained } },
    ],
  });

  if (resultStatusOf(exam) === "published") {
    await container.audit.record({
      tenantId: tenantOf(req),
      actorUserId: req.user?.id,
      action: "exam.marks.edited_after_publish",
      entityType: "ExamMark",
      entityId: existing.id,
      metadata: { before: existing.marksObtained, after: patch.marksObtained },
    });
  }

  res.status(200).json({ success: true, message: "Exam mark updated successfully", data: examMark });
});

export const deleteExamMark = asyncHandler(async (req: Request, res: Response) => {
  const existing = await ExamMark.findById(req.params.id);
  if (!existing) throw new AppError(404, "Exam mark not found");
  await ExamMark.findByIdAndDelete(req.params.id);
  await container.audit.record({
    tenantId: tenantOf(req),
    actorUserId: req.user?.id,
    action: "exam.marks.deleted",
    entityType: "ExamMark",
    entityId: existing.id,
    metadata: { examId: refId(existing.examId), studentId: refId(existing.studentId), marks: existing.marksObtained },
  });

  res.status(200).json({ success: true, message: "Exam mark deleted successfully" });
});

export const getStudentExamResults = asyncHandler(async (req: Request, res: Response) => {
  const scope = resolveScope(req);
  const { studentId } = req.params;
  assertStudentAccess(scope, studentId);

  let filter: any = { studentId, status: { $in: ["evaluated", "published"] } };
  filter = scopeMarkFilter(scope, filter);

  const results = await ExamMark.find(filter)
    .populate("examId", "name examType totalMarks passingMarks date courseId resultStatus")
    .sort("-createdAt");

  res.status(200).json({ success: true, data: results });
});

export const getExamMarksByClassRoom = asyncHandler(async (req: Request, res: Response) => {
  const scope = resolveScope(req);
  const { classRoomId } = req.params;
  if (!scope.all && scope.role === "teacher") assertCanTeachClass(scope, classRoomId);
  if (!scope.all && scope.role !== "teacher" && !scope.classRoomIds.has(classRoomId)) {
    throw new AppError(403, "You do not have access to this class");
  }
  const { page, limit, sortBy, sortOrder } = getPaginationParams(req.query);
  const { status } = req.query;

  const exams = await Exam.find({ classRoomId }).lean();
  let filter: any = { examId: { $in: exams.map((exam: any) => String(exam._id || exam.id)) } };
  if (status) filter.status = status;
  if (!scope.all) {
    const visible = visibleExamIds(scope) || new Set<string>();
    filter.examId = { $in: exams.map((e: any) => String(e.id)).filter((id: string) => visible.has(id)) };
    if (scope.role !== "teacher") filter.studentId = { $in: Array.from(scope.studentIds) };
  }

  const skip = (page - 1) * limit;
  const sortOptions: any = { [sortBy]: sortOrder === "asc" ? 1 : -1 };

  const [examMarks, total] = await Promise.all([
    ExamMark.find(filter)
      .populate("examId", "name examType totalMarks passingMarks date resultStatus")
      .populate("studentId", "firstName lastName studentId")
      .populate("evaluatedBy", "email role")
      .sort(sortOptions)
      .skip(skip)
      .limit(limit)
      .lean(),
    ExamMark.countDocuments(filter),
  ]);

  res.status(200).json({ success: true, ...createPaginationResult(examMarks, total, page, limit) });
});
