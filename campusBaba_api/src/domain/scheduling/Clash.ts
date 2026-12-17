/** Pure Domain: timetable clash detection for classes, batches, rooms and teachers. */
export interface ScheduleSlot {
  id?: string;
  dayOfWeek: number; // 0 = Sunday … 6 = Saturday
  startsAt: string; // "HH:MM"
  endsAt: string;
  teacherId?: string | null;
  room?: string | null;
  batchId?: string | null;
  classRoomId?: string | null;
}

export function toMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
  if (!m) throw new Error(`Invalid time '${hhmm}' (use HH:MM)`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) throw new Error(`Invalid time '${hhmm}'`);
  return h * 60 + min;
}

export function overlaps(a: ScheduleSlot, b: ScheduleSlot): boolean {
  if (a.dayOfWeek !== b.dayOfWeek) return false;
  return toMinutes(a.startsAt) < toMinutes(b.endsAt) && toMinutes(b.startsAt) < toMinutes(a.endsAt);
}

export interface Clash {
  with: string | undefined;
  reason: "teacher" | "room" | "batch" | "class";
}

/** Returns every clash between `candidate` and existing slots (ignores the candidate's own id). */
export function findClashes(candidate: ScheduleSlot, existing: ScheduleSlot[]): Clash[] {
  if (toMinutes(candidate.endsAt) <= toMinutes(candidate.startsAt)) throw new Error("End time must be after start time");
  const out: Clash[] = [];
  for (const s of existing) {
    if (candidate.id && s.id === candidate.id) continue;
    if (!overlaps(candidate, s)) continue;
    if (candidate.teacherId && s.teacherId && candidate.teacherId === s.teacherId) out.push({ with: s.id, reason: "teacher" });
    if (candidate.room && s.room && candidate.room.toLowerCase() === s.room.toLowerCase()) out.push({ with: s.id, reason: "room" });
    if (candidate.batchId && s.batchId && candidate.batchId === s.batchId) out.push({ with: s.id, reason: "batch" });
    if (candidate.classRoomId && s.classRoomId && candidate.classRoomId === s.classRoomId) out.push({ with: s.id, reason: "class" });
  }
  return out;
}

/** Number of occurrences of a weekday within a calendar month (for per-class remuneration). */
export function weekdayCountInMonth(period: string, dayOfWeek: number): number {
  const m = /^(\d{4})-(\d{2})$/.exec(period);
  if (!m) throw new Error("period must be YYYY-MM");
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const days = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  let n = 0;
  for (let d = 1; d <= days; d++) if (new Date(Date.UTC(y, mo, d)).getUTCDay() === dayOfWeek) n++;
  return n;
}
