import { Request, Response } from "express";
import { Student, ClassRoom, nextSequence } from "../models";
import { asyncHandler } from "../middlewares/asyncHandler";
import { AppError } from "../middlewares/errorHandler";
import {
  getPaginationParams,
  createPaginationResult,
} from "../utils/pagination";
import { container } from "../composition/container";
import { resolveScope, assertStudentAccess, assertStaff } from "../middlewares/accessScope";
import { auditTenant, refId } from "./controllerContext";

/** Fields a teacher/guardian/student may see about a student (no fees, no guardian contact for teachers). */
const LIMITED_STUDENT_FIELDS = [
  "_id", "id", "studentId", "firstName", "lastName", "name", "classRoomId", "rollNumber", "section",
  "status", "photoUrl", "gender", "dateOfBirth", "bloodGroup", "batchId", "parentId", "email", "phone",
];
function limitStudent(s: any): any {
  if (!s) return s;
  const out: any = {};
  for (const k of LIMITED_STUDENT_FIELDS) if (s[k] !== undefined) out[k] = s[k];
  return out;
}

/** Fields a non-admin may never write on a student record. */
const PROTECTED_STUDENT_FIELDS = ["studentId", "tenant_id", "_id", "id", "createdAt"];

export const createStudent = asyncHandler(
  async (req: Request, res: Response) => {
    const targetStatus = req.body.status || "active";
    const tenantKey = req.tenant?.subdomain || req.resolvedTenantSlug;

    // P0-9 Fix: Atomic quota enforcement (supports -1 for Unlimited students)
    if (tenantKey && targetStatus === "active") {
      const saasTenant = container.platformSaas.getTenant(tenantKey);
      const maxStudents =
        req.tenant?.maxStudents ?? saasTenant?.maxStudents ?? -1;
      const activeStudentsCount = await Student.countDocuments({
        status: "active",
      }).catch(() => 0);
      try {
        container.platformSaas.reserveQuotaSlot({
          tenantKey,
          resource: "students",
          currentCountInDb: activeStudentsCount,
          limit: maxStudents,
        });
      } catch (err: any) {
        throw new AppError(403, err.message);
      }
    }

    // Guardian 1:1 vs 1:Many student monitoring enforcement
    if (tenantKey && req.body.parentId) {
      const saasTenant = container.platformSaas.getTenant(tenantKey);
      const multiAllowed =
        (req.tenant as any)?.guardianMultiStudentAllowed ??
        saasTenant?.guardianMultiStudentAllowed ??
        true;
      if (!multiAllowed) {
        const existingChildrenForParent = await Student.countDocuments({
          parentId: req.body.parentId,
        }).catch(() => 0);
        if (existingChildrenForParent >= 1) {
          throw new AppError(
            403,
            "Organization policy restricts each Guardian portal account to monitoring 1 student (1:1 mode enabled)."
          );
        }
      }
    }

    // D-16 Fix: Check classroom capacity and increment currentEnrollment
    if (req.body.classRoomId) {
      const classRoom = await ClassRoom.findById(req.body.classRoomId);
      if (classRoom && classRoom.currentEnrollment >= classRoom.capacity) {
        throw new AppError(
          400,
          `Classroom '${classRoom.name}' has reached maximum capacity (${classRoom.capacity})`
        );
      }
    }

    const seq = await nextSequence("student");
    const studentId = `STU-${String(seq).padStart(4, "0")}`;
    const student = await Student.create({ ...req.body, studentId });

    if (student.classRoomId) {
      await ClassRoom.findByIdAndUpdate(student.classRoomId, {
        $inc: { currentEnrollment: 1 },
      });
    }

    res.status(201).json({
      success: true,
      message: "Student created successfully",
      data: student,
    });
  }
);

export const getAllStudents = asyncHandler(
  async (req: Request, res: Response) => {
    const { page, limit, sortBy, sortOrder } = getPaginationParams(req.query);
    const { status, classRoomId, search } = req.query;

    const scope = resolveScope(req);
    const filter: any = {};
    if (!scope.all && !(scope.role === "teacher" && !scope.teacherAssigned)) {
      filter._id = { $in: Array.from(scope.studentIds) };
    }
    if (status) filter.status = status;
    if (classRoomId) filter.classRoomId = classRoomId;
    if (search) {
      filter.$or = [
        { studentId: { $regex: search, $options: "i" } },
        { firstName: { $regex: search, $options: "i" } },
        { lastName: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ];
    }

    const skip = (page - 1) * limit;
    const sortOptions: any = { [sortBy]: sortOrder === "asc" ? 1 : -1 };

    const [students, total] = await Promise.all([
      Student.find(filter)
        .populate("parentId", "firstName lastName email phone")
        .populate("classRoomId", "name roomNumber")
        .sort(sortOptions)
        .skip(skip)
        .limit(limit)
        .lean(),
      Student.countDocuments(filter),
    ]);

    const visible = scope.all ? students : students.map(limitStudent);
    const result = createPaginationResult(visible, total, page, limit);

    res.status(200).json({
      success: true,
      ...result,
    });
  }
);

export const getStudentById = asyncHandler(
  async (req: Request, res: Response) => {
    const scope = resolveScope(req);
    assertStudentAccess(scope, req.params.id);
    const student = await Student.findById(req.params.id)
      .populate("parentId", "firstName lastName email phone relationship")
      .populate("classRoomId", "name roomNumber departmentId courseId");

    if (!student) {
      throw new AppError(404, "Student not found");
    }

    res.status(200).json({
      success: true,
      data: scope.all ? student : limitStudent(student),
    });
  }
);

export const updateStudent = asyncHandler(
  async (req: Request, res: Response) => {
    const existing = await Student.findById(req.params.id);
    if (!existing) {
      throw new AppError(404, "Student not found");
    }

    // P0-9 Fix: Prevent bypassing maxStudents by creating inactive and updating to active
    if (
      req.tenant &&
      existing.status !== "active" &&
      req.body.status === "active"
    ) {
      const activeStudentsCount = await Student.countDocuments({
        status: "active",
      });
      try {
        container.platformSaas.reserveQuotaSlot({
          tenantKey: req.tenant.subdomain,
          resource: "students",
          currentCountInDb: activeStudentsCount,
          limit: req.tenant.maxStudents,
        });
      } catch (err: any) {
        throw new AppError(403, err.message);
      }
    }

    const patch: any = { ...req.body };
    for (const k of PROTECTED_STUDENT_FIELDS) delete patch[k];

    // Class transfer: check capacity of the new class and move the enrollment counter.
    const fromClass = refId(existing.classRoomId) || "";
    const toClass = patch.classRoomId !== undefined ? String(patch.classRoomId || "") : fromClass;
    if (toClass && toClass !== fromClass) {
      const target = await ClassRoom.findById(toClass);
      if (!target) throw new AppError(400, "Target classroom not found");
      if (target.currentEnrollment >= target.capacity) {
        throw new AppError(400, `Classroom '${target.name}' has reached maximum capacity (${target.capacity})`);
      }
    }

    const student = await Student.findByIdAndUpdate(req.params.id, patch, {
      new: true,
      runValidators: true,
    });

    if (toClass !== fromClass) {
      if (fromClass) await ClassRoom.findByIdAndUpdate(fromClass, { $inc: { currentEnrollment: -1 } });
      if (toClass) await ClassRoom.findByIdAndUpdate(toClass, { $inc: { currentEnrollment: 1 } });
      await auditTenant(req, "student.transferred", "Student", req.params.id, { fromClass, toClass });
    }
    if (patch.status && patch.status !== existing.status) {
      await auditTenant(req, "student.status_changed", "Student", req.params.id, {
        from: existing.status,
        to: patch.status,
      });
    }

    res.status(200).json({
      success: true,
      message: "Student updated successfully",
      data: student,
    });
  }
);

export const deleteStudent = asyncHandler(
  async (req: Request, res: Response) => {
    const student = await Student.findByIdAndDelete(req.params.id);

    if (!student) {
      throw new AppError(404, "Student not found");
    }

    if (student.classRoomId) {
      await ClassRoom.findByIdAndUpdate(refId(student.classRoomId), {
        $inc: { currentEnrollment: -1 },
      });
    }
    await auditTenant(req, "student.deleted", "Student", req.params.id, {
      studentId: student.studentId,
      name: [student.firstName, student.lastName].filter(Boolean).join(" "),
    });

    res.status(200).json({
      success: true,
      message: "Student deleted successfully",
    });
  }
);

export const getStudentStats = asyncHandler(
  async (req: Request, res: Response) => {
    assertStaff(resolveScope(req));
    const stats = await Student.aggregate([
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
        },
      },
    ]);

    const totalStudents = await Student.countDocuments();
    const activeStudents = await Student.countDocuments({ status: "active" });

    res.status(200).json({
      success: true,
      data: {
        total: totalStudents,
        active: activeStudents,
        byStatus: stats,
      },
    });
  }
);
