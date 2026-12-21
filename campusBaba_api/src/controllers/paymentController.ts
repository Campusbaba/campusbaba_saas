import { Request, Response } from "express";
import { Payment } from "../models";
import { Student } from "../models";
import { nextSequence } from "../models";
import { asyncHandler } from "../middlewares/asyncHandler";
import { AppError } from "../middlewares/errorHandler";
import {
  getPaginationParams,
  createPaginationResult,
} from "../utils/pagination";
import { resolveScope, assertStudentAccess, assertStaff, AccessScope } from "../middlewares/accessScope";
import { auditTenant, hasPermission, refId } from "./controllerContext";
import { PERMISSIONS } from "../domain/rbac/Permissions";

/** Non-staff callers (students/guardians) only see payments of their own students. */
function scopePaymentFilter(scope: AccessScope, filter: Record<string, any>): Record<string, any> {
  if (scope.all) return filter;
  const allowed = Array.from(scope.studentIds);
  if (filter.studentId) {
    return { ...filter, studentId: allowed.includes(String(filter.studentId)) ? filter.studentId : "__none__" };
  }
  return { ...filter, studentId: { $in: allowed } };
}

/** Payment fields that money-moving edits touch: these are audited with before/after values. */
const AUDITED_PAYMENT_FIELDS = ["amount", "paymentStatus", "discount", "waiver", "paidDate", "dueDate", "paymentMethod"];

export const createPayment = asyncHandler(
  async (req: Request, res: Response) => {
    const seq = await nextSequence("payment");
    const paymentId = `PAY-${String(seq).padStart(4, "0")}`;
    const payment = await Payment.create({ ...req.body, paymentId, createdBy: req.user?.id });
    await auditTenant(req, "payment.created", "Payment", String(payment._id || payment.id), {
      paymentId,
      studentId: refId(payment.studentId),
      amount: payment.amount,
      paymentStatus: payment.paymentStatus,
    });

    res.status(201).json({
      success: true,
      message: "Payment created successfully",
      data: payment,
    });
  },
);

export const getAllPayments = asyncHandler(
  async (req: Request, res: Response) => {
    const { page, limit, sortBy, sortOrder } = getPaginationParams(req.query);
    const {
      studentId,
      courseId,
      paymentStatus,
      paymentType,
      academicYear,
      semester,
      startDate,
      endDate,
    } = req.query;

    const scope = resolveScope(req);
    let filter: any = {};
    if (studentId) filter.studentId = studentId;
    if (courseId) filter.courseId = courseId;
    if (paymentStatus) filter.paymentStatus = paymentStatus;
    if (paymentType) filter.paymentType = paymentType;
    if (academicYear) filter.academicYear = academicYear;
    if (semester) filter.semester = semester;
    if (startDate || endDate) {
      filter.dueDate = {};
      if (startDate) filter.dueDate.$gte = new Date(startDate as string);
      if (endDate) filter.dueDate.$lte = new Date(endDate as string);
    }
    if (req.query.includeVoided !== "true") filter.voided = { $ne: true };
    filter = scopePaymentFilter(scope, filter);

    const skip = (page - 1) * limit;
    const sortOptions: any = { [sortBy]: sortOrder === "asc" ? 1 : -1 };

    const [payments, total] = await Promise.all([
      Payment.find(filter)
        .populate("studentId", "firstName lastName email studentId status")
        .populate("courseId", "name code")
        .sort(sortOptions)
        .skip(skip)
        .limit(limit)
        .lean(),
      Payment.countDocuments(filter),
    ]);

    const result = createPaginationResult(payments, total, page, limit);

    res.status(200).json({
      success: true,
      ...result,
    });
  },
);

export const getPaymentById = asyncHandler(
  async (req: Request, res: Response) => {
    const payment = await Payment.findById(req.params.id)
      .populate(
        "studentId",
        "firstName lastName email phone studentId status classRoomId",
      )
      .populate("courseId", "name code credits duration");

    if (!payment) {
      throw new AppError(404, "Payment not found");
    }
    assertStudentAccess(resolveScope(req), refId(payment.studentId));

    res.status(200).json({
      success: true,
      data: payment,
    });
  },
);

export const updatePayment = asyncHandler(
  async (req: Request, res: Response) => {
    const existing = await Payment.findById(req.params.id);
    if (!existing) {
      throw new AppError(404, "Payment not found");
    }
    if (existing.voided) throw new AppError(409, "This payment has been voided and can no longer be edited");
    const patch: any = { ...req.body };
    for (const k of ["paymentId", "voided", "voidedAt", "voidedBy", "voidReason", "_id", "id"]) delete patch[k];
    if (
      (patch.discount !== undefined || patch.waiver !== undefined) &&
      !hasPermission(req, PERMISSIONS.FEES_WAIVE)
    ) {
      throw new AppError(403, "Granting discounts or waivers requires the fees.waive permission");
    }
    const payment = await Payment.findByIdAndUpdate(req.params.id, { ...patch, modifiedBy: req.user?.id }, {
      new: true,
      runValidators: true,
    });
    if (!payment) throw new AppError(404, "Payment not found");

    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of AUDITED_PAYMENT_FIELDS) {
      if (patch[k] !== undefined && String(patch[k]) !== String((existing as any)[k])) {
        changes[k] = { from: (existing as any)[k] ?? null, to: patch[k] };
      }
    }
    if (Object.keys(changes).length) {
      await auditTenant(req, "payment.updated", "Payment", req.params.id, { changes });
    }

    // Auto-activate student when an admin marks the payment as paid
    if (req.body.paymentStatus === "paid") {
      await Student.findByIdAndUpdate(refId(payment.studentId), { status: "active" });
    }

    res.status(200).json({
      success: true,
      message: "Payment updated successfully",
      data: payment,
    });
  },
);

export const deletePayment = asyncHandler(
  async (req: Request, res: Response) => {
    // Financial records are never hard-deleted: DELETE voids the payment and keeps it for the audit trail.
    const payment = await Payment.findById(req.params.id);
    if (!payment) {
      throw new AppError(404, "Payment not found");
    }
    if (!hasPermission(req, PERMISSIONS.FEES_VOID)) {
      throw new AppError(403, "Voiding a payment requires the fees.void permission");
    }
    if (payment.voided) throw new AppError(409, "Payment is already voided");
    const reason = String(req.body?.reason || req.query.reason || "").slice(0, 500);
    await Payment.findByIdAndUpdate(req.params.id, {
      voided: true,
      voidedAt: new Date(),
      voidedBy: req.user?.id,
      voidReason: reason || null,
      previousStatus: payment.paymentStatus,
      paymentStatus: "cancelled",
    });
    await auditTenant(req, "payment.voided", "Payment", req.params.id, {
      paymentId: payment.paymentId,
      amount: payment.amount,
      previousStatus: payment.paymentStatus,
      reason,
    });

    res.status(200).json({
      success: true,
      message: "Payment voided successfully",
    });
  },
);

export const getPaymentStats = asyncHandler(
  async (req: Request, res: Response) => {
    assertStaff(resolveScope(req));
    const { academicYear, semester } = req.query;

    const filter: any = { voided: { $ne: true } };
    if (academicYear) filter.academicYear = academicYear;
    if (semester) filter.semester = semester;

    const stats = await Payment.aggregate([
      { $match: filter },
      {
        $group: {
          _id: "$paymentStatus",
          count: { $sum: 1 },
          totalAmount: { $sum: "$amount" },
        },
      },
    ]);

    const totalRevenue = await Payment.aggregate([
      { $match: { ...filter, paymentStatus: "paid" } },
      {
        $group: {
          _id: null,
          total: { $sum: "$amount" },
        },
      },
    ]);

    const pendingAmount = await Payment.aggregate([
      { $match: { ...filter, paymentStatus: "pending" } },
      {
        $group: {
          _id: null,
          total: { $sum: "$amount" },
        },
      },
    ]);

    res.status(200).json({
      success: true,
      data: {
        byStatus: stats,
        totalRevenue: totalRevenue[0]?.total || 0,
        pendingAmount: pendingAmount[0]?.total || 0,
      },
    });
  },
);

export const getStudentPayments = asyncHandler(
  async (req: Request, res: Response) => {
    const { studentId } = req.params;
    assertStudentAccess(resolveScope(req), studentId);

    const payments = await Payment.find({ studentId, voided: { $ne: true } })
      .populate("courseId", "name code")
      .sort("-dueDate");

    const summary = await Payment.aggregate([
      { $match: { studentId, voided: { $ne: true } } },
      {
        $group: {
          _id: "$paymentStatus",
          count: { $sum: 1 },
          totalAmount: { $sum: "$amount" },
        },
      },
    ]);

    res.status(200).json({
      success: true,
      data: {
        payments,
        summary,
      },
    });
  },
);

/**
 * GET /payments/enrollments
 * Lists all students enrolled in courses along with their payment status.
 * Query params: paymentStatus, courseId, academicYear, semester
 */
export const getEnrolledStudents = asyncHandler(
  async (req: Request, res: Response) => {
    assertStaff(resolveScope(req));
    const { page, limit } = getPaginationParams(req.query);
    const { paymentStatus, courseId, academicYear, semester } = req.query;

    const match: any = { voided: { $ne: true } };
    if (paymentStatus) match.paymentStatus = paymentStatus;
    if (courseId) match.courseId = String(courseId);
    if (academicYear) match.academicYear = academicYear;
    if (semester) match.semester = semester;

    const skip = (page - 1) * limit;

    const [enrollments, total] = await Promise.all([
      Payment.aggregate([
        { $match: match },
        {
          $lookup: {
            from: "students",
            localField: "studentId",
            foreignField: "_id",
            as: "student",
          },
        },
        { $unwind: "$student" },
        {
          $lookup: {
            from: "courses",
            localField: "courseId",
            foreignField: "_id",
            as: "course",
          },
        },
        { $unwind: { path: "$course", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 1,
            paymentStatus: 1,
            paymentType: 1,
            amount: 1,
            dueDate: 1,
            paidDate: 1,
            academicYear: 1,
            semester: 1,
            remarks: 1,
            "student._id": 1,
            "student.studentId": 1,
            "student.firstName": 1,
            "student.lastName": 1,
            "student.email": 1,
            "student.phone": 1,
            "student.status": 1,
            "course._id": 1,
            "course.name": 1,
            "course.code": 1,
            "course.credits": 1,
            "course.duration": 1,
          },
        },
        { $sort: { "student.firstName": 1, dueDate: -1 } },
        { $skip: skip },
        { $limit: limit },
      ]),
      Payment.countDocuments(match),
    ]);

    const result = createPaginationResult(enrollments, total, page, limit);

    res.status(200).json({
      success: true,
      ...result,
    });
  },
);

/**
 * PATCH /payments/:id/activate-student
 * Admin activates a student after confirming their payment is 'paid'.
 */
export const activateStudent = asyncHandler(
  async (req: Request, res: Response) => {
    const payment = await Payment.findById(req.params.id);

    if (!payment) {
      throw new AppError(404, "Payment not found");
    }

    if (payment.paymentStatus !== "paid") {
      throw new AppError(
        400,
        `Cannot activate student — payment status is '${payment.paymentStatus}'. Payment must be 'paid' first.`,
      );
    }

    await auditTenant(req, "student.activated", "Student", refId(payment.studentId), {
      paymentId: payment.paymentId,
    });
    const student = await Student.findByIdAndUpdate(
      refId(payment.studentId),
      { status: "active" },
      { new: true },
    ).select("studentId firstName lastName email status");

    if (!student) {
      throw new AppError(404, "Student not found");
    }

    res.status(200).json({
      success: true,
      message: `Student ${student.firstName} ${student.lastName} has been activated successfully`,
      data: {
        student,
        payment: {
          _id: payment._id,
          paymentStatus: payment.paymentStatus,
          amount: payment.amount,
          paidDate: payment.paidDate,
        },
      },
    });
  },
);
