/**
 * Coaching batch rows were first written in snake_case (batch_id, student_id, teacher_staff_id) by
 * BangladeshModulesService and later in camelCase by the Phase C modules. These accessors read
 * both, so old and new rows behave the same everywhere.
 */
export const enrollmentBatchId = (e: any): string => String(e?.batchId ?? e?.batch_id ?? "");
export const enrollmentStudentId = (e: any): string => String(e?.studentId ?? e?.student_id ?? "");
export const isActiveEnrollment = (e: any): boolean => (e?.status || "active") === "active" && !e?.is_waitlisted && !e?.isWaitlisted;
export const batchTeacherId = (b: any): string => String(b?.teacherId ?? b?.teacher_staff_id ?? b?.teacherStaffId ?? "");
export const batchMonthlyFee = (b: any): number => Number(b?.monthlyFee ?? b?.monthly_fee ?? 0);
export const batchCode = (b: any): string => String(b?.batchCode ?? b?.batch_code ?? "");
