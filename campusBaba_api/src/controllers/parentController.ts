import { Request, Response } from "express";
import { Parent, Student, nextSequence } from "../models";
import { asyncHandler } from "../middlewares/asyncHandler";
import { AppError } from "../middlewares/errorHandler";
import {
  getPaginationParams,
  createPaginationResult,
} from "../utils/pagination";
import { container } from "../composition/container";
import { resolveScope, childrenOfGuardian, AccessScope } from "../middlewares/accessScope";
import { auditTenant, refId } from "./controllerContext";

/** Guardian ids the caller may see: staff all; guardian self; student/teacher the guardians of their students. */
function visibleGuardianIds(scope: AccessScope): Set<string> | null {
  if (scope.all) return null;
  if (scope.role === "parent") return new Set([scope.referenceId]);
  const ids = new Set<string>();
  const studentIds = scope.role === "teacher" && !scope.teacherAssigned ? null : scope.studentIds;
  for (const s of container.rlsStore.findMany<any>("students", (s) => !studentIds || studentIds.has(String(s.id)))) {
    if (s.parentId) ids.add(refId(s.parentId));
  }
  for (const l of container.rlsStore.findMany<any>(
    "student_guardians",
    (l) => !studentIds || studentIds.has(String(l.studentId))
  )) {
    ids.add(String(l.guardianId));
  }
  return ids;
}

const GUARDIAN_CONTACT_FIELDS = ["_id", "id", "parentId", "firstName", "lastName", "relationship", "phone", "email"];
function contactOnly(p: any) {
  const out: any = {};
  for (const k of GUARDIAN_CONTACT_FIELDS) if (p?.[k] !== undefined) out[k] = p[k];
  return out;
}

function assertGuardianVisible(req: Request, guardianId: string): AccessScope {
  const scope = resolveScope(req);
  const visible = visibleGuardianIds(scope);
  if (visible && !visible.has(String(guardianId))) {
    throw new AppError(403, "You do not have access to this guardian");
  }
  return scope;
}

export const createParent = asyncHandler(
  async (req: Request, res: Response) => {
    const tenantKey = req.tenant?.subdomain || req.resolvedTenantSlug;
    if (tenantKey) {
      const saasTenant = container.platformSaas.getTenant(tenantKey);
      const maxGuardians =
        (req.tenant as any)?.maxGuardians ??
        saasTenant?.maxGuardians ??
        -1;
      const currentGuardians = await Parent.countDocuments().catch(() => 0);
      try {
        container.platformSaas.reserveQuotaSlot({
          tenantKey,
          resource: "guardians",
          currentCountInDb: currentGuardians,
          limit: maxGuardians,
        });
      } catch (err: any) {
        throw new AppError(403, err.message);
      }
    }

    const seq = await nextSequence("parent");
    const parentId = `PAR-${String(seq).padStart(4, "0")}`;
    const parent = await Parent.create({ ...req.body, parentId });

    res.status(201).json({
      success: true,
      message: "Parent created successfully",
      data: parent,
    });
  },
);

export const getAllParents = asyncHandler(
  async (req: Request, res: Response) => {
    const { page, limit, sortBy, sortOrder } = getPaginationParams(req.query);
    const { search } = req.query;

    const scope = resolveScope(req);
    const visible = visibleGuardianIds(scope);
    const filter: any = {};
    if (visible) filter._id = { $in: Array.from(visible) };
    if (search) {
      filter.$or = [
        { parentId: { $regex: search, $options: "i" } },
        { firstName: { $regex: search, $options: "i" } },
        { lastName: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ];
    }

    const skip = (page - 1) * limit;
    const sortOptions: any = { [sortBy]: sortOrder === "asc" ? 1 : -1 };

    const [parents, total] = await Promise.all([
      Parent.find(filter).sort(sortOptions).skip(skip).limit(limit).lean(),
      Parent.countDocuments(filter),
    ]);

    const result = createPaginationResult(
      scope.all || scope.role === "parent" ? parents : parents.map(contactOnly),
      total,
      page,
      limit
    );

    res.status(200).json({
      success: true,
      ...result,
    });
  },
);

export const getParentById = asyncHandler(
  async (req: Request, res: Response) => {
    const scope = assertGuardianVisible(req, req.params.id);
    const parent = await Parent.findById(req.params.id);

    if (!parent) {
      throw new AppError(404, "Parent not found");
    }

    if (!scope.all && scope.role !== "parent") {
      res.status(200).json({ success: true, data: contactOnly(parent.toObject()) });
      return;
    }

    // Children: direct parentId link plus the student_guardians join table.
    const children = await Student.find({ _id: { $in: childrenOfGuardian(req.params.id) } })
      .select("firstName lastName email status classRoomId")
      .populate("classRoomId", "name roomNumber");

    res.status(200).json({
      success: true,
      data: {
        ...parent.toObject(),
        children,
      },
    });
  },
);

export const updateParent = asyncHandler(
  async (req: Request, res: Response) => {
    const scope = resolveScope(req);
    if (!scope.all && !(scope.role === "parent" && scope.referenceId === String(req.params.id))) {
      throw new AppError(403, "You can only update your own guardian profile");
    }
    const patch: any = { ...req.body };
    for (const k of ["parentId", "_id", "id", "tenant_id"]) delete patch[k];
    const parent = await Parent.findByIdAndUpdate(req.params.id, patch, {
      new: true,
      runValidators: true,
    });

    if (!parent) {
      throw new AppError(404, "Parent not found");
    }

    res.status(200).json({
      success: true,
      message: "Parent updated successfully",
      data: parent,
    });
  },
);

export const deleteParent = asyncHandler(
  async (req: Request, res: Response) => {
    const linked = childrenOfGuardian(req.params.id);
    if (linked.length && req.query.force !== "true") {
      throw new AppError(
        409,
        `This guardian is linked to ${linked.length} student(s). Re-assign them first or pass ?force=true.`
      );
    }
    const parent = await Parent.findByIdAndDelete(req.params.id);

    if (!parent) {
      throw new AppError(404, "Parent not found");
    }
    for (const l of container.rlsStore.findMany<any>("student_guardians", (l) => String(l.guardianId) === req.params.id)) {
      container.rlsStore.deleteById("student_guardians", String(l.id));
    }
    await auditTenant(req, "guardian.deleted", "Guardian", req.params.id, {
      parentId: parent.parentId,
      linkedStudents: linked.length,
    });

    res.status(200).json({
      success: true,
      message: "Parent deleted successfully",
    });
  },
);

export const getParentChildren = asyncHandler(
  async (req: Request, res: Response) => {
    const scope = assertGuardianVisible(req, req.params.id);
    if (!scope.all && scope.role !== "parent") {
      throw new AppError(403, "Only staff and the guardian can list a guardian's children");
    }
    const children = await Student.find({ _id: { $in: childrenOfGuardian(req.params.id) } }).populate(
      "classRoomId",
      "name roomNumber departmentId courseId",
    );

    res.status(200).json({
      success: true,
      data: children,
    });
  },
);
