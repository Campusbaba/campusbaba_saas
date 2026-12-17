import { Request, Response } from "express";
import { Notice  } from "../models";
import { asyncHandler } from "../middlewares/asyncHandler";
import { AppError } from "../middlewares/errorHandler";
import {
  getPaginationParams,
  createPaginationResult,
} from "../utils/pagination";
import { resolveScope, AccessScope } from "../middlewares/accessScope";
import { auditTenant, refId } from "./controllerContext";

/** Audiences a role may read (notices targeted at other audiences are hidden). */
function audiencesFor(scope: AccessScope): string[] | null {
  if (scope.all) return null;
  if (scope.role === "teacher") return ["all", "teacher", "student", "parent"];
  if (scope.role === "student") return ["all", "student"];
  if (scope.role === "parent") return ["all", "parent"];
  return ["all"];
}

function applyAudienceScope(scope: AccessScope, filter: Record<string, any>) {
  const allowed = audiencesFor(scope);
  if (!allowed) return filter;
  const requested = filter.targetAudience?.$in as string[] | undefined;
  const effective = requested ? requested.filter((a) => allowed.includes(a)) : allowed;
  const out: Record<string, any> = { ...filter, targetAudience: { $in: effective.length ? effective : ["__none__"] } };
  // Non-staff only see published notices.
  if (scope.role !== "teacher") out.status = "published";
  return out;
}

/** Teachers may only edit/delete notices they authored; staff may edit any. */
async function assertCanEditNotice(req: Request, notice: any) {
  const scope = resolveScope(req);
  if (scope.all) return;
  const author = refId(notice.createdBy);
  if (author !== req.user?.id && author !== scope.referenceId) {
    throw new AppError(403, "You can only change notices you created");
  }
}

export const createNotice = asyncHandler(
  async (req: Request, res: Response) => {
    const scope = resolveScope(req);
    const body: any = { ...req.body, createdBy: req.user?.id };
    if (!scope.all) {
      // Teachers publish to students/parents/teachers only, never institution-wide "staff" notices.
      const aud: string[] = Array.isArray(body.targetAudience) ? body.targetAudience : [body.targetAudience].filter(Boolean);
      if (aud.some((a) => !["student", "parent", "teacher"].includes(a))) {
        throw new AppError(403, "Teachers can only address notices to students, parents or teachers");
      }
    }
    const notice = await Notice.create(body);

    res.status(201).json({
      success: true,
      message: "Notice created successfully",
      data: notice,
    });
  },
);

export const getAllNotices = asyncHandler(
  async (req: Request, res: Response) => {
    const { page, limit, sortBy, sortOrder } = getPaginationParams(req.query);
    const { category, status, priority, targetAudience } = req.query;

    let filter: any = {};
    if (category) filter.category = category;
    if (status) filter.status = status;
    if (priority) filter.priority = priority;
    if (targetAudience) filter.targetAudience = { $in: [targetAudience] };
    filter = applyAudienceScope(resolveScope(req), filter);

    const skip = (page - 1) * limit;
    const sortOptions: any = { [sortBy]: sortOrder === "asc" ? 1 : -1 };

    const [notices, total] = await Promise.all([
      Notice.find(filter)
        .populate("createdBy", "firstName lastName email")
        .populate("modifiedBy", "firstName lastName email")
        .sort(sortOptions)
        .skip(skip)
        .limit(limit)
        .lean(),
      Notice.countDocuments(filter),
    ]);

    const result = createPaginationResult(notices, total, page, limit);

    res.status(200).json({
      success: true,
      ...result,
    });
  },
);

export const getNoticesByTeacherId = asyncHandler(
  async (req: Request, res: Response) => {
    const { page, limit, sortBy, sortOrder } = getPaginationParams(req.query);
    const { category, status, priority, targetAudience } = req.query;
    const teacherId = req.params.teacherId;

    let filter: any = { createdBy: teacherId };
    if (category) filter.category = category;
    if (status) filter.status = status;
    if (priority) filter.priority = priority;
    if (targetAudience) filter.targetAudience = { $in: [targetAudience] };
    filter = applyAudienceScope(resolveScope(req), filter);

    const skip = (page - 1) * limit;
    const sortOptions: any = { [sortBy]: sortOrder === "asc" ? 1 : -1 };

    const [notices, total] = await Promise.all([
      Notice.find(filter)
        .populate("createdBy", "firstName lastName email")
        .populate("modifiedBy", "firstName lastName email")
        .sort(sortOptions)
        .skip(skip)
        .limit(limit)
        .lean(),
      Notice.countDocuments(filter),
    ]);

    const result = createPaginationResult(notices, total, page, limit);

    res.status(200).json({
      success: true,
      ...result,
    });
  },
);

export const getNoticeById = asyncHandler(
  async (req: Request, res: Response) => {
    const notice = await Notice.findById(req.params.id).populate(
      "createdBy",
      "firstName lastName email phone",
    );

    if (!notice) {
      throw new AppError(404, "Notice not found");
    }
    const allowed = audiencesFor(resolveScope(req));
    if (allowed) {
      const aud: string[] = Array.isArray(notice.targetAudience) ? notice.targetAudience : [notice.targetAudience];
      if (!aud.some((a) => allowed.includes(a))) throw new AppError(404, "Notice not found");
    }

    res.status(200).json({
      success: true,
      data: notice,
    });
  },
);

export const updateNotice = asyncHandler(
  async (req: Request, res: Response) => {
    const existing = await Notice.findById(req.params.id);
    if (!existing) throw new AppError(404, "Notice not found");
    await assertCanEditNotice(req, existing);
    const { modifiedBy: _ignored, modifiedByModel: _ignoredModel, createdBy: _c, ...rest } = req.body;
    const updateData = { ...rest, modifiedBy: req.user?.id };
    const notice = await Notice.findByIdAndUpdate(req.params.id, updateData, {
      new: true,
      runValidators: true,
    });

    if (!notice) {
      throw new AppError(404, "Notice not found");
    }

    res.status(200).json({
      success: true,
      message: "Notice updated successfully",
      data: notice,
    });
  },
);

export const deleteNotice = asyncHandler(
  async (req: Request, res: Response) => {
    const existing = await Notice.findById(req.params.id);
    if (!existing) throw new AppError(404, "Notice not found");
    await assertCanEditNotice(req, existing);
    const notice = await Notice.findByIdAndDelete(req.params.id);

    if (!notice) {
      throw new AppError(404, "Notice not found");
    }
    await auditTenant(req, "notice.deleted", "Notice", req.params.id, { title: notice.title });

    res.status(200).json({
      success: true,
      message: "Notice deleted successfully",
    });
  },
);

export const getActiveNotices = asyncHandler(
  async (req: Request, res: Response) => {
    const { targetAudience } = req.query;

    const filter: any = {
      status: "published",
      $or: [
        { expiryDate: { $exists: false } },
        { expiryDate: { $gte: new Date() } },
      ],
    };

    if (targetAudience) {
      filter.targetAudience = { $in: [targetAudience, "all"] };
    }
    const allowed = audiencesFor(resolveScope(req));
    if (allowed) {
      const req_ = (filter.targetAudience?.$in as string[] | undefined) || allowed;
      filter.targetAudience = { $in: req_.filter((a) => allowed.includes(a)) };
    }

    const notices = await Notice.find(filter)
      .populate("createdBy", "firstName lastName")
      .sort("-priority -publishDate")
      .limit(20);

    res.status(200).json({
      success: true,
      data: notices,
    });
  },
);
