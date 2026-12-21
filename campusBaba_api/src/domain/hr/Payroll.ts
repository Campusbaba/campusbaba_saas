import { round2 } from "../fees/FeeEngine";

/** Pure Domain: monthly payslip computation. */
export interface SalaryComponent {
  name: string;
  amount: number;
  kind?: "flat" | "percent_of_basic";
}

export interface SalaryStructure {
  basic: number;
  allowances: SalaryComponent[];
  deductions: SalaryComponent[];
}

export interface AttendanceSummary {
  workingDays: number;
  absentDays: number; // unapproved absences
  unpaidLeaveDays: number;
}

function componentAmount(c: SalaryComponent, basic: number) {
  return round2(c.kind === "percent_of_basic" ? (basic * c.amount) / 100 : c.amount);
}

export function computePayslip(structure: SalaryStructure, att: AttendanceSummary) {
  const basic = round2(structure.basic);
  const allowances = structure.allowances.map((a) => ({ name: a.name, amount: componentAmount(a, basic) }));
  const fixedDeductions = structure.deductions.map((d) => ({ name: d.name, amount: componentAmount(d, basic) }));
  const gross = round2(basic + allowances.reduce((s, a) => s + a.amount, 0));
  const lossDays = Math.max(0, (att.absentDays || 0) + (att.unpaidLeaveDays || 0));
  const perDay = att.workingDays > 0 ? gross / att.workingDays : 0;
  const lossOfPay = round2(Math.min(gross, perDay * lossDays));
  const deductions = [...fixedDeductions, ...(lossOfPay > 0 ? [{ name: `Loss of pay (${lossDays} day(s))`, amount: lossOfPay }] : [])];
  const totalDeductions = round2(deductions.reduce((s, d) => s + d.amount, 0));
  return { basic, allowances, deductions, gross, totalDeductions, net: round2(Math.max(0, gross - totalDeductions)) };
}

/** Inclusive day count between two YYYY-MM-DD dates. */
export function daysBetweenInclusive(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) throw new Error("Invalid date range");
  return Math.round((b - a) / 86_400_000) + 1;
}
