import { Request, Response } from "express";
import { Teacher, nextSequence } from "../models";
import { asyncHandler } from "../middlewares/asyncHandler";
import { AppError } from "../middlewares/errorHandler";
import {
  getPaginationParams,
  createPaginationResult,
} from "../utils/pagination";
import { container } from "../composition/container";
import { resolveScope } from "../middlewares/accessScope";
import { auditTenant } from "./controllerContext";

/** Directory view of a teacher for non-staff (no salary, NID, address, bank, personal phone). */
const TEACHER_DIRECTORY_FIELDS = [
  "_id", "id", "teacherId", "firstName", "lastName", "designation", "departmentId", "subjects",
  "specialization", "qualification", "email", "photoUrl", "profileImage", "status",
];
function directoryView(t: any) {
  const out: any = {};
  for (const k of TEACHER_DIRECTORY_FIELDS) if (t?.[k] !== undefined) out[k] = t[k];
  return out;
}
const PROTECTED_TEACHER_FIELDS = ["teacherId", "_id", "id", "tenant_id", "staffKind"];

export const createTeacher = asyncHandler(
  async (req: Request, res: Response) => {
    const targetStatus = req.body.status || "active";

    // P0-9 Fix: Atomic teacher quota check
    if (req.tenant && targetStatus === "active") {
      const activeTeachersCount = await Teacher.countDocuments({
        status: "active",
      });
      try {
        container.platformSaas.reserveQuotaSlot({
          tenantKey: req.tenant.subdomain,
          resource: "teachers",
          currentCountInDb: activeTeachersCount,
          limit: req.tenant.maxTeachers,
        });
      } catch (err: any) {
        throw new AppError(403, err.message);
      }
    }

    const seq = await nextSequence("teacher");
    const teacherId = `TCH-${String(seq).padStart(4, "0")}`;
    const teacher = await Teacher.create({ ...req.body, teacherId });
    await auditTenant(req, "teacher.created", "Teacher", String(teacher._id || teacher.id), { teacherId });

    res.status(201).json({
      success: true,
      message: "Teacher created successfully",
      data: teacher,
    });
  }
);

export const getAllTeachers = asyncHandler(
  async (req: Request, res: Response) => {
    const { page, limit, sortBy, sortOrder } = getPaginationParams(req.query);
    const { status, departmentId, search } = req.query;

    const filter: any = {};
    if (status) filter.status = status;
    if (departmentId) filter.departmentId = departmentId;
    if (search) {
      filter.$or = [
        { teacherId: { $regex: search, $options: "i" } },
        { firstName: { $regex: search, $options: "i" } },
        { lastName: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ];
    }

    const skip = (page - 1) * limit;
    const sortOptions: any = { [sortBy]: sortOrder === "asc" ? 1 : -1 };

    const [teachers, total] = await Promise.all([
      Teacher.find(filter)
        .populate("departmentId", "name code")
        .sort(sortOptions)
        .skip(skip)
        .limit(limit)
        .lean(),
      Teacher.countDocuments(filter),
    ]);

    const scope = resolveScope(req);
    const visible = scope.all ? teachers : teachers.map(directoryView);
    const result = createPaginationResult(visible, total, page, limit);

    res.status(200).json({
      success: true,
      ...result,
    });
  }
);

export const getTeacherById = asyncHandler(
  async (req: Request, res: Response) => {
    const teacher = await Teacher.findById(req.params.id).populate(
      "departmentId",
      "name code description"
    );

    if (!teacher) {
      throw new AppError(404, "Teacher not found");
    }

    const scope = resolveScope(req);
    const self = scope.role === "teacher" && scope.referenceId === String(req.params.id);
    res.status(200).json({
      success: true,
      data: scope.all || self ? teacher : directoryView(teacher),
    });
  }
);

export const updateTeacher = asyncHandler(
  async (req: Request, res: Response) => {
    const existing = await Teacher.findById(req.params.id);
    if (!existing) {
      throw new AppError(404, "Teacher not found");
    }

    if (
      req.tenant &&
      existing.status !== "active" &&
      req.body.status === "active"
    ) {
      const activeTeachersCount = await Teacher.countDocuments({
        status: "active",
      });
      try {
        container.platformSaas.reserveQuotaSlot({
          tenantKey: req.tenant.subdomain,
          resource: "teachers",
          currentCountInDb: activeTeachersCount,
          limit: req.tenant.maxTeachers,
        });
      } catch (err: any) {
        throw new AppError(403, err.message);
      }
    }

    const patch: any = { ...req.body };
    for (const k of PROTECTED_TEACHER_FIELDS) delete patch[k];
    const teacher = await Teacher.findByIdAndUpdate(req.params.id, patch, {
      new: true,
      runValidators: true,
    });
    const sensitive = ["salary", "status", "designation", "departmentId"].filter(
      (k) => patch[k] !== undefined && String(patch[k]) !== String((existing as any)[k])
    );
    if (sensitive.length) {
      await auditTenant(req, "teacher.updated", "Teacher", req.params.id, {
        changes: Object.fromEntries(sensitive.map((k) => [k, { from: (existing as any)[k] ?? null, to: patch[k] }])),
      });
    }

    res.status(200).json({
      success: true,
      message: "Teacher updated successfully",
      data: teacher,
    });
  }
);

export const deleteTeacher = asyncHandler(
  async (req: Request, res: Response) => {
    const teacher = await Teacher.findByIdAndDelete(req.params.id);

    if (!teacher) {
      throw new AppError(404, "Teacher not found");
    }
    await auditTenant(req, "teacher.deleted", "Teacher", req.params.id, {
      teacherId: teacher.teacherId,
      name: [teacher.firstName, teacher.lastName].filter(Boolean).join(" "),
    });

    res.status(200).json({
      success: true,
      message: "Teacher deleted successfully",
    });
  }
);

export const getTeacherStats = asyncHandler(
  async (_req: Request, res: Response) => {
    const stats = await Teacher.aggregate([
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
        },
      },
    ]);

    const totalTeachers = await Teacher.countDocuments();
    const activeTeachers = await Teacher.countDocuments({ status: "active" });

    res.status(200).json({
      success: true,
      data: {
        total: totalTeachers,
        active: activeTeachers,
        byStatus: stats,
      },
    });
  }
);
