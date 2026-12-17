import { Request, Response } from "express";
import { Attendance  } from "../models";
import { Student  } from "../models";
import { asyncHandler } from "../middlewares/asyncHandler";
import { AppError } from "../middlewares/errorHandler";
import {
  getPaginationParams,
  createPaginationResult,
} from "../utils/pagination";
import {
  resolveScope,
  assertCanTeachClass,
  assertStudentAccess,
  studentFilterFor,
  AccessScope,
} from "../middlewares/accessScope";
import { auditTenant, hasPermission, refId } from "./controllerContext";
import { PERMISSIONS } from "../domain/rbac/Permissions";

/** Teachers may correct attendance up to this many days after the date; later edits need attendance.edit. */
const TEACHER_EDIT_WINDOW_DAYS = 3;
const VALID_STATUSES = new Set(["present", "absent", "late", "excused", "leave", "half_day"]);

function assertWithinEditWindow(req: Request, date: Date | string) {
  if (hasPermission(req, PERMISSIONS.ATTENDANCE_EDIT)) return;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) throw new AppError(400, "Invalid attendance date");
  const ageDays = (Date.now() - d.getTime()) / 86_400_000;
  if (ageDays > TEACHER_EDIT_WINDOW_DAYS) {
    throw new AppError(403, `Attendance older than ${TEACHER_EDIT_WINDOW_DAYS} days can only be changed by an administrator`);
  }
  if (ageDays < -1) throw new AppError(400, "Attendance cannot be marked for a future date");
}

/** Every student in the payload must belong to the class being marked. */
async function assertStudentsInClass(classRoomId: string, studentIds: string[]) {
  const ids = Array.from(new Set(studentIds.map(String)));
  if (!ids.length) return;
  const rows = await Student.find({ _id: { $in: ids } }).lean();
  const byId = new Map(rows.map((r: any) => [String(r._id || r.id), r]));
  for (const id of ids) {
    const st: any = byId.get(id);
    if (!st) throw new AppError(400, `Student ${id} not found`);
    if (st.classRoomId && refId(st.classRoomId) !== String(classRoomId)) {
      throw new AppError(400, `Student ${st.studentId || id} is not in this class`);
    }
  }
}

function scopeAttendanceFilter(scope: AccessScope, filter: Record<string, any>): Record<string, any> {
  const restriction = studentFilterFor(scope);
  if (!restriction) return filter;
  const allowed: string[] = restriction.studentId.$in;
  if (filter.studentId) {
    return { ...filter, studentId: allowed.includes(String(filter.studentId)) ? filter.studentId : "__none__" };
  }
  if (scope.role === "teacher" && filter.classRoomId === undefined) {
    return { ...filter, $or: [{ studentId: { $in: allowed } }, { classRoomId: { $in: Array.from(scope.classRoomIds) } }] };
  }
  return { ...filter, studentId: { $in: allowed } };
}

export const createAttendance = asyncHandler(
  async (req: Request, res: Response) => {
    const { studentId, classRoomId } = req.body;
    const date = req.body.date || new Date().toISOString().slice(0, 10);
    const scope = resolveScope(req);
    assertCanTeachClass(scope, classRoomId);
    assertWithinEditWindow(req, date);
    await assertStudentsInClass(classRoomId, [studentId]);
    const existing = await Attendance.findOne({ studentId, classRoomId, date: new Date(date) });
    const attendance = await Attendance.findOneAndUpdate(
      { studentId, classRoomId, date: new Date(date) },
      { ...req.body, date: new Date(date), markedBy: req.user?.referenceId || req.user?.id },
      { upsert: true, new: true, runValidators: true },
    );
    if (existing && existing.status !== req.body.status) {
      await auditTenant(req, "attendance.corrected", "Attendance", String(existing._id || existing.id), {
        studentId,
        date,
        from: existing.status,
        to: req.body.status,
      });
    }

    res.status(200).json({
      success: true,
      message: "Attendance saved successfully",
      data: attendance,
    });
  },
);

export const bulkCreateAttendance = asyncHandler(
  async (req: Request, res: Response) => {
    const { classRoomId, date, attendanceRecords } = req.body;
    const scope = resolveScope(req);
    assertCanTeachClass(scope, classRoomId);
    assertWithinEditWindow(req, date);
    await assertStudentsInClass(
      classRoomId,
      attendanceRecords.map((r: any) => r.studentId)
    );
    const markedBy = req.user?.referenceId || req.user?.id;

    // Re-submitting the register for the same day updates rows instead of duplicating them.
    const attendance: any[] = [];
    let corrected = 0;
    for (const record of attendanceRecords) {
      if (record.status && !VALID_STATUSES.has(String(record.status))) {
        throw new AppError(400, `Invalid attendance status '${record.status}'`);
      }
      const key = { studentId: record.studentId, classRoomId, date: new Date(date) };
      const prev = await Attendance.findOne(key);
      if (prev && prev.status !== record.status) corrected++;
      attendance.push(
        await Attendance.findOneAndUpdate(key, { ...record, classRoomId, date: new Date(date), markedBy }, {
          upsert: true,
          new: true,
        })
      );
    }
    if (corrected) {
      await auditTenant(req, "attendance.register_corrected", "ClassRoom", String(classRoomId), { date, corrected });
    }

    res.status(201).json({
      success: true,
      message: "Bulk attendance marked successfully",
      data: attendance,
    });
  },
);

export const getAllAttendance = asyncHandler(
  async (req: Request, res: Response) => {
    const { page, limit, sortBy, sortOrder } = getPaginationParams(req.query);
    const { classRoomId, studentId, status, startDate, endDate } = req.query;

    let filter: any = {};
    if (classRoomId) filter.classRoomId = classRoomId;
    if (studentId) filter.studentId = studentId;
    if (status) filter.status = status;
    if (startDate || endDate) {
      filter.date = {};
      if (startDate) filter.date.$gte = new Date(startDate as string);
      if (endDate) filter.date.$lte = new Date(endDate as string);
    }
    filter = scopeAttendanceFilter(resolveScope(req), filter);

    const skip = (page - 1) * limit;
    const sortOptions: any = { [sortBy]: sortOrder === "asc" ? 1 : -1 };

    const [attendance, total] = await Promise.all([
      Attendance.find(filter)
        .populate("studentId", "firstName lastName email")
        .populate("classRoomId", "name roomNumber")
        .populate("markedBy", "firstName lastName")
        .sort(sortOptions)
        .skip(skip)
        .limit(limit)
        .lean(),
      Attendance.countDocuments(filter),
    ]);

    const result = createPaginationResult(attendance, total, page, limit);

    res.status(200).json({
      success: true,
      ...result,
    });
  },
);

export const getAttendanceByClassRoom = asyncHandler(
  async (req: Request, res: Response) => {
    const { classRoomId } = req.params;
    const { date } = req.query;
    const scope = resolveScope(req);
    if (scope.role === "student" || scope.role === "parent") {
      throw new AppError(403, "Class registers are only available to staff");
    }
    if (scope.role === "teacher" && scope.teacherAssigned && !scope.classRoomIds.has(String(classRoomId))) {
      throw new AppError(403, "You are not assigned to this class");
    }

    const filter: any = { classRoomId };
    if (date) {
      const targetDate = new Date(date as string);
      filter.date = {
        $gte: new Date(targetDate.setHours(0, 0, 0, 0)),
        $lt: new Date(targetDate.setHours(23, 59, 59, 999)),
      };
    }

    const attendance = await Attendance.find(filter)
      .populate("studentId", "firstName lastName email profileImage")
      .populate("markedBy", "firstName lastName")
      .sort("studentId");

    // Get all students in the classroom
    const allStudents = await Student.find({
      classRoomId,
      status: "active",
    }).select("firstName lastName email profileImage");

    // Merge with attendance data
    const attendanceMap = new Map(
      attendance.map((a) => [refId(a.studentId), a]),
    );

    const result = allStudents.map((student) => {
      const attendanceRecord = attendanceMap.get(String(student._id || student.id));
      return {
        student,
        attendance: attendanceRecord || null,
      };
    });

    res.status(200).json({
      success: true,
      data: result,
    });
  },
);

export const updateAttendance = asyncHandler(
  async (req: Request, res: Response) => {
    const existing = await Attendance.findById(req.params.id);
    if (!existing) {
      throw new AppError(404, "Attendance record not found");
    }
    const scope = resolveScope(req);
    assertCanTeachClass(scope, refId(existing.classRoomId));
    assertWithinEditWindow(req, existing.date);
    const patch: any = {};
    for (const k of ["status", "remarks", "checkInTime", "checkOutTime"]) {
      if (req.body[k] !== undefined) patch[k] = req.body[k];
    }
    if (patch.status && !VALID_STATUSES.has(String(patch.status))) {
      throw new AppError(400, `Invalid attendance status '${patch.status}'`);
    }
    patch.markedBy = req.user?.referenceId || req.user?.id;
    const attendance = await Attendance.findByIdAndUpdate(req.params.id, patch, { new: true, runValidators: true });
    if (patch.status && patch.status !== existing.status) {
      await auditTenant(req, "attendance.corrected", "Attendance", req.params.id, {
        studentId: refId(existing.studentId),
        date: existing.date,
        from: existing.status,
        to: patch.status,
      });
    }

    res.status(200).json({
      success: true,
      message: "Attendance updated successfully",
      data: attendance,
    });
  },
);

export const deleteAttendance = asyncHandler(
  async (req: Request, res: Response) => {
    const attendance = await Attendance.findByIdAndDelete(req.params.id);

    if (!attendance) {
      throw new AppError(404, "Attendance record not found");
    }
    await auditTenant(req, "attendance.deleted", "Attendance", req.params.id, {
      studentId: refId(attendance.studentId),
      date: attendance.date,
      status: attendance.status,
    });

    res.status(200).json({
      success: true,
      message: "Attendance deleted successfully",
    });
  },
);

export const getAttendanceStats = asyncHandler(
  async (req: Request, res: Response) => {
    const { classRoomId, startDate, endDate, studentId } = req.query;

    let filter: any = {};
    if (classRoomId) filter.classRoomId = classRoomId;
    if (studentId) filter.studentId = studentId;
    if (startDate || endDate) {
      filter.date = {};
      if (startDate) filter.date.$gte = new Date(startDate as string);
      if (endDate) filter.date.$lte = new Date(endDate as string);
    }
    filter = scopeAttendanceFilter(resolveScope(req), filter);

    const stats = await Attendance.aggregate([
      { $match: filter },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
        },
      },
    ]);

    const total = stats.reduce((sum, stat) => sum + stat.count, 0);
    const present = stats.find((s) => s._id === "present")?.count || 0;
    const attendanceRate = total > 0 ? (present / total) * 100 : 0;

    res.status(200).json({
      success: true,
      data: {
        byStatus: stats,
        total,
        attendanceRate: attendanceRate.toFixed(2),
      },
    });
  },
);
