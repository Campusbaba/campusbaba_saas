export interface BdGradeResult {
  percentage: number;
  letterGrade: "A+" | "A" | "A-" | "B" | "C" | "D" | "F";
  gradePoint: number;
  passed: boolean;
}

/**
 * Official Bangladesh NCTB 5.00 GPA Grade & Grade Point (GP) Evaluator
 * - 80% - 100%: A+ (5.00)
 * - 70% - 79%:  A  (4.00)
 * - 60% - 69%:  A- (3.50)
 * - 50% - 59%:  B  (3.00)
 * - 40% - 49%:  C  (2.00)
 * - 33% - 39%:  D  (1.00)
 * - 0%  - 32%:  F  (0.00)
 */
export function evaluateBdGrade(obtained: number, total: number): BdGradeResult {
  const pct = total > 0 ? Math.max(0, Math.min(100, (obtained / total) * 100)) : 0;
  if (pct >= 80) return { percentage: pct, letterGrade: "A+", gradePoint: 5.0, passed: true };
  if (pct >= 70) return { percentage: pct, letterGrade: "A", gradePoint: 4.0, passed: true };
  if (pct >= 60) return { percentage: pct, letterGrade: "A-", gradePoint: 3.5, passed: true };
  if (pct >= 50) return { percentage: pct, letterGrade: "B", gradePoint: 3.0, passed: true };
  if (pct >= 40) return { percentage: pct, letterGrade: "C", gradePoint: 2.0, passed: true };
  if (pct >= 33) return { percentage: pct, letterGrade: "D", gradePoint: 1.0, passed: true };
  return { percentage: pct, letterGrade: "F", gradePoint: 0.0, passed: false };
}

export function computeGrade(obtained: number, total: number): string {
  return evaluateBdGrade(obtained, total).letterGrade;
}

export function computeGradePoint(obtained: number, total: number): number {
  return evaluateBdGrade(obtained, total).gradePoint;
}

export function gradeToGradePoint(grade?: string): number {
  switch ((grade || "").trim().toUpperCase()) {
    case "A+":
      return 5.0;
    case "A":
      return 4.0;
    case "A-":
      return 3.5;
    case "B":
      return 3.0;
    case "C":
      return 2.0;
    case "D":
      return 1.0;
    default:
      return 0.0;
  }
}
