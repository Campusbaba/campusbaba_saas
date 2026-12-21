/**
 * Pure Domain: exam result publication workflow.
 *   draft -> submitted -> moderated -> approved -> published
 * `reopen` returns a submitted/moderated/approved/published exam to draft for corrections.
 * Exams created before the workflow existed (no resultStatus) are treated as published,
 * so existing schools keep seeing their historical results.
 */
export type ExamResultStatus = "draft" | "submitted" | "moderated" | "approved" | "published";
export type ExamResultAction = "submit" | "moderate" | "approve" | "publish" | "reopen";

const TRANSITIONS: Record<ExamResultAction, { from: ExamResultStatus[]; to: ExamResultStatus }> = {
  submit: { from: ["draft"], to: "submitted" },
  moderate: { from: ["submitted"], to: "moderated" },
  approve: { from: ["submitted", "moderated"], to: "approved" },
  publish: { from: ["approved"], to: "published" },
  reopen: { from: ["submitted", "moderated", "approved", "published"], to: "draft" },
};

export function resultStatusOf(exam: { resultStatus?: string | null } | null | undefined): ExamResultStatus {
  const s = exam?.resultStatus;
  return (s && ["draft", "submitted", "moderated", "approved", "published"].includes(s) ? s : "published") as ExamResultStatus;
}

export function nextExamResultStatus(from: ExamResultStatus, action: ExamResultAction): ExamResultStatus {
  const rule = TRANSITIONS[action];
  if (!rule) throw new Error(`Unknown result action '${action}'`);
  if (!rule.from.includes(from)) {
    throw new Error(`Cannot ${action} results that are ${from} (allowed from: ${rule.from.join(", ")})`);
  }
  return rule.to;
}
