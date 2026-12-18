import bcrypt from "bcryptjs";
import { container } from "../composition/container";
import { config } from "../config";
import { RlsTenantStore } from "../infrastructure/persistence/postgres/rlsTransaction";
import { TENANT_RLS_TABLES, type TenantRlsTableName } from "../infrastructure/persistence/postgres/schema";
import { db, serial } from "../application/modules/store";
import { addWaiver, generateInvoices } from "../application/modules/fees";
import { admitStudent } from "../application/modules/students";
import { round2, statusOf, totals } from "../domain/fees/FeeEngine";

/**
 * Demo tenant data: a realistic Bangladeshi secondary school with a year of history, so every
 * module has something to show and every screen can be tried (create, edit, delete).
 *
 * - Deterministic: a fixed PRNG seed, so every reset produces the same school.
 * - Relative to today: the 12 months of history end in the current month, so the demo never
 *   looks stale.
 * - Side-effect free: no SMS, e-mail or payment-gateway calls (receipts are written directly
 *   instead of through `fees.collect`, which would text guardians).
 * - Only ever runs against slugs listed in DEMO_TENANTS (see `assertDemoTenant`).
 */

export const DEMO_PASSWORD = "password123";

/** Tables kept across a reset: tenant configuration rather than demo content. */
const KEEP_ON_RESET = new Set<TenantRlsTableName>(["tenant_limits", "provider_credentials", "roles", "role_permissions", "sms_credit_ledger"]);

export interface DemoSeedSummary {
  tenant: string;
  students: number;
  teachers: number;
  invoices: number;
  receipts: number;
  expenses: number;
  attendance: number;
  exams: number;
  marks: number;
  durationMs: number;
}

// ---------------------------------------------------------------------------
// Guard
// ---------------------------------------------------------------------------

export function demoTenants(): string[] {
  return config.demo.tenants;
}

export function isDemoTenant(slug: string | null | undefined): boolean {
  return !!slug && demoTenants().includes(String(slug).toLowerCase());
}

export function assertDemoTenant(slug: string): void {
  if (!isDemoTenant(slug)) {
    throw Object.assign(new Error(`'${slug}' is not a demo workspace. Only DEMO_TENANTS (${demoTenants().join(", ") || "none"}) can be reset.`), { status: 403 });
  }
}

// ---------------------------------------------------------------------------
// Reset (wipe + seed), serialised per tenant
// ---------------------------------------------------------------------------

const running = new Map<string, Promise<DemoSeedSummary>>();
const lastReset = new Map<string, Date>();

export function lastDemoReset(slug: string): Date | null {
  return lastReset.get(slug) || null;
}

/**
 * Deletes the tenant's content and seeds fresh demo data. Concurrent calls for the same tenant
 * share one run. Changes are flushed to the database before resolving.
 */
export function resetDemoTenant(slug: string, opts: { now?: Date } = {}): Promise<DemoSeedSummary> {
  const key = String(slug).toLowerCase();
  assertDemoTenant(key);
  const inFlight = running.get(key);
  if (inFlight) return inFlight;
  const job = (async () => {
    const started = Date.now();
    const summary = await RlsTenantStore.runWithTenantContext({ tenantId: key, tenantSlug: key }, async () => {
      wipeTenantContent();
      return seedDemoContent(key, opts.now || new Date());
    });
    await container.durability.flush();
    lastReset.set(key, new Date());
    return { ...summary, durationMs: Date.now() - started };
  })().finally(() => running.delete(key));
  running.set(key, job);
  return job;
}

function wipeTenantContent(): number {
  let n = 0;
  for (const table of TENANT_RLS_TABLES) {
    if (KEEP_ON_RESET.has(table)) continue;
    for (const row of container.rlsStore.findMany<any>(table)) {
      if (container.rlsStore.deleteById(table, String(row.id))) n++;
    }
  }
  return n;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY = 86_400_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d = 1) => new Date(Date.UTC(y, m, d));
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
const monthStart = (d: Date) => utc(d.getUTCFullYear(), d.getUTCMonth(), 1);
const lastDayOfMonth = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

const MALE = ["Tanvir", "Rafi", "Arif", "Sakib", "Nayeem", "Fahim", "Imran", "Rakib", "Shuvo", "Tamim", "Mahin", "Rifat", "Siam", "Ayaan", "Zarif", "Labib", "Ehsan", "Shahriar", "Mehedi", "Raihan"];
const FEMALE = ["Nusrat", "Sadia", "Tasnim", "Mim", "Raisa", "Anika", "Farzana", "Sumaiya", "Lamia", "Jannat", "Tahmina", "Nabila", "Ishrat", "Maliha", "Orpa", "Prioty", "Sabrina", "Afsana", "Rumana", "Tanjila"];
const SURNAMES = ["Ahmed", "Hossain", "Rahman", "Islam", "Chowdhury", "Khan", "Sarker", "Uddin", "Akter", "Begum", "Talukder", "Mia", "Bhuiyan", "Haque", "Siddique", "Roy", "Das", "Saha", "Karim", "Mollah"];
const GUARDIAN_MALE = ["Abdul", "Mizanur", "Shafiqul", "Nazrul", "Jahangir", "Kamal", "Habibur", "Anwar", "Mosharraf", "Faruk", "Delwar", "Rezaul", "Golam", "Aminul", "Shahidul"];
const OCCUPATIONS = ["Business", "Service holder", "Teacher", "Banker", "Doctor", "Engineer", "Farmer", "Government officer", "Shop owner", "Expatriate (KSA)"];

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------

let passwordHash: string | null = null;
async function demoPasswordHash(): Promise<string> {
  if (!passwordHash) passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  return passwordHash;
}

async function seedDemoContent(slug: string, now: Date): Promise<Omit<DemoSeedSummary, "durationMs">> {
  const rand = prng(20261219);
  const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];
  const chance = (p: number) => rand() < p;
  const between = (lo: number, hi: number) => Math.round(lo + rand() * (hi - lo));

  const today = utc(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const thisMonth = monthStart(today);
  const historyStart = utc(thisMonth.getUTCFullYear(), thisMonth.getUTCMonth() - 11, 1);
  const months = Array.from({ length: 12 }, (_, i) => utc(historyStart.getUTCFullYear(), historyStart.getUTCMonth() + i, 1));
  const year = today.getUTCFullYear();
  const hash = await demoPasswordHash();
  const usedPhones = new Set<string>(["01711000000", "01711000001", "01711000002", "01711000003", "01711000004"]);
  const phone = () => {
    for (;;) {
      const p = `01${pick(["3", "5", "6", "7", "8", "9"])}${String(between(10000000, 99999999))}`;
      if (!usedPhones.has(p)) {
        usedPhones.add(p);
        return p;
      }
    }
  };
  const AREAS: Array<[string, string]> = [["Mirpur", "1216"], ["Dhanmondi", "1209"], ["Uttara", "1230"], ["Mohammadpur", "1207"], ["Banasree", "1219"], ["Rampura", "1219"], ["Bashundhara", "1229"], ["Shyamoli", "1207"]];
  const address = () => {
    const [area, zip] = pick(AREAS);
    return { street: `House ${between(1, 120)}, Road ${between(1, 30)}, ${area}`, city: "Dhaka", state: "Dhaka Division", zipCode: zip, country: "Bangladesh" };
  };
  const emergency = (name: string, relationship: string, tel: string) => ({ name, relationship, phone: tel });
  const login = (id: string, email: string, role: string, referenceId: string) =>
    db.insert("tenant_memberships", { id, email, password: hash, role, referenceId, isActive: true });

  // ---- academic structure ------------------------------------------------
  const prevYear = db.insert("academic_years", { name: `Session ${year - 1}`, startDate: `${year - 1}-01-01`, endDate: `${year - 1}-12-31`, isCurrent: false });
  const curYear = db.insert("academic_years", { name: `Session ${year}`, startDate: `${year}-01-01`, endDate: `${year}-12-31`, isCurrent: true });

  const departments = {
    science: db.insert("departments", { name: "Science", code: "SCI", description: "NCTB Science group", status: "active" }),
    humanities: db.insert("departments", { name: "Humanities", code: "HUM", description: "NCTB Humanities group", status: "active" }),
    business: db.insert("departments", { name: "Business Studies", code: "BUS", description: "NCTB Business Studies group", status: "active" }),
  };
  const morning = db.insert("shifts", { name: "Morning", startsAt: "07:30", endsAt: "12:15" });
  db.insert("shifts", { name: "Day", startsAt: "12:30", endsAt: "17:15" });

  const LEVELS = [
    { n: 6, section: "Padma", fee: 2800, dept: departments.humanities },
    { n: 7, section: "Meghna", fee: 3000, dept: departments.humanities },
    { n: 8, section: "Jamuna", fee: 3200, dept: departments.business },
    { n: 9, section: "Science", fee: 3600, dept: departments.science },
    { n: 10, section: "Science", fee: 4000, dept: departments.science },
  ];
  const levels = LEVELS.map((l) => ({
    ...l,
    level: db.insert("class_levels", { name: `Class ${l.n}`, numericLevel: l.n, sortOrder: l.n }),
    course: db.insert("courses", { name: `Class ${l.n} (NCTB ${year})`, code: `C${l.n}-${year}`, credits: 10, duration: 12, departmentId: l.dept.id, status: "active" }),
  }));

  const SUBJECTS = [
    ["Bangla", "BAN"], ["English", "ENG"], ["Mathematics", "MATH"], ["General Science", "SCI"], ["Physics", "PHY"], ["Chemistry", "CHEM"],
    ["Bangladesh & Global Studies", "BGS"], ["ICT", "ICT"], ["Islam & Moral Education", "REL"], ["Accounting", "ACC"],
  ] as const;
  const subjects = Object.fromEntries(SUBJECTS.map(([name, code]) => [code, db.insert("subjects", { name, code, fullMarks: 100, passMarks: 33, isOptional: code === "ACC" })])) as Record<string, any>;

  // ---- staff ----------------------------------------------------------------
  const superAdmin = db.insert("staff", {
    id: `sadm-1-${slug}`, employeeId: "SADM-0001", staff_type: "superadmin", firstName: "Organization", lastName: "Owner",
    email: "superadmin@demo.campusbaba.com", phone: "+8801711000000", position: "Organization SuperAdmin", department: "Administration", salary: 0, status: "active",
    gender: "male", address: address(), emergencyContact: emergency("Office desk", "colleague", "+8801711000001"),
  });
  const employeeRow = async (id: string | null, p: { firstName: string; lastName: string; position: string; salary: number; email?: string; phone?: string; gender?: string }) =>
    db.insert("staff", {
      ...(id ? { id } : {}),
      employeeId: await serial("employee", "EMP-", 4), staffKind: "employee", staff_type: p.position === "Principal" ? "admin" : "employee",
      firstName: p.firstName, lastName: p.lastName, email: p.email || `${p.firstName.toLowerCase()}.${p.lastName.toLowerCase().replace(/\W+/g, "")}@demo.campusbaba.com`,
      phone: p.phone || phone(), gender: p.gender || "male", position: p.position, department: "Administration", salary: p.salary,
      address: address(), emergencyContact: emergency(`${pick(GUARDIAN_MALE)} ${p.lastName}`, "spouse", phone()),
      joiningDate: utc(year - 3, 0, 1), dateOfBirth: utc(1980 + between(0, 15), between(0, 11), between(1, 28)), status: "active",
    });
  const principal = await employeeRow(`emp-admin-${slug}`, { firstName: "Kamrul", lastName: "Hasan", position: "Principal", salary: 28000, email: "admin@demo.campusbaba.com", phone: "+8801711000001" });
  const employees = [
    principal,
    await employeeRow(null, { firstName: "Shirin", lastName: "Akter", position: "Accountant", salary: 20000, gender: "female" }),
    await employeeRow(null, { firstName: "Mahbub", lastName: "Alam", position: "Librarian", salary: 15000 }),
    await employeeRow(null, { firstName: "Rubel", lastName: "Mia", position: "Office Assistant", salary: 11000 }),
    await employeeRow(null, { firstName: "Jalal", lastName: "Uddin", position: "Security Guard", salary: 10000 }),
  ];

  type TeacherSeed = { id?: string; firstName: string; lastName: string; qualification: string; spec: string[]; salary: number; email?: string; phone?: string; gender: string; dept: any };
  const TEACHERS: TeacherSeed[] = [
    { id: `tch-1-${slug}`, firstName: "Milon", lastName: "Hossain", qualification: "M.Sc in Physics (DU)", spec: ["PHY", "MATH"], salary: 28000, email: "teacher@demo.campusbaba.com", phone: "+8801711000002", gender: "male", dept: departments.science },
    { firstName: "Farhana", lastName: "Yasmin", qualification: "M.A in Bangla (JU)", spec: ["BAN"], salary: 24000, gender: "female", dept: departments.humanities },
    { firstName: "Rashed", lastName: "Karim", qualification: "M.A in English (CU)", spec: ["ENG"], salary: 24000, gender: "male", dept: departments.humanities },
    { firstName: "Nasima", lastName: "Begum", qualification: "M.Sc in Mathematics (RU)", spec: ["MATH"], salary: 25000, gender: "female", dept: departments.science },
    { firstName: "Tariqul", lastName: "Islam", qualification: "M.Sc in Chemistry (DU)", spec: ["CHEM", "SCI"], salary: 24000, gender: "male", dept: departments.science },
    { firstName: "Sharmin", lastName: "Sultana", qualification: "M.S.S in Political Science (DU)", spec: ["BGS"], salary: 21000, gender: "female", dept: departments.humanities },
    { firstName: "Abu", lastName: "Sayeed", qualification: "B.Sc in CSE (KUET)", spec: ["ICT"], salary: 22000, gender: "male", dept: departments.science },
    { firstName: "Moulana", lastName: "Abdur Rahim", qualification: "Kamil (Islamic Arabic University)", spec: ["REL"], salary: 20000, gender: "male", dept: departments.humanities },
    { firstName: "Selina", lastName: "Parvin", qualification: "M.Com in Accounting (NU)", spec: ["ACC"], salary: 21000, gender: "female", dept: departments.business },
  ];
  const teachers: any[] = [];
  for (const t of TEACHERS) {
    teachers.push(
      db.insert("staff", {
        ...(t.id ? { id: t.id } : {}),
        teacherId: await serial("teacher", "TCH-", 4), staffKind: "teacher",
        firstName: t.firstName, lastName: t.lastName, email: t.email || `${t.firstName.toLowerCase()}.${t.lastName.toLowerCase().replace(/\W+/g, "")}@demo.campusbaba.com`,
        phone: t.phone || phone(), gender: t.gender, qualification: t.qualification, experience: between(3, 18), salary: t.salary,
        address: address(), emergencyContact: emergency(`${pick(GUARDIAN_MALE)} ${t.lastName}`, t.gender === "female" ? "husband" : "wife", phone()),
        specialization: t.spec.map((c) => subjects[c].name), departmentId: t.dept.id, designation: t.id ? "Senior Teacher" : "Assistant Teacher",
        joiningDate: utc(year - between(1, 8), between(0, 11), 1), dateOfBirth: utc(1978 + between(0, 18), between(0, 11), between(1, 28)), status: "active",
      })
    );
  }
  const teacherFor = (code: string, level = 10) => {
    if (code === "MATH") return level >= 9 ? teachers[0] : teachers[3]; // Milon: Classes 9–10, Nasima: 6–8
    return teachers[Math.max(0, TEACHERS.findIndex((t) => t.spec.includes(code)))];
  };
  const milon = teachers[0];

  // ---- classes ----------------------------------------------------------------
  const classTeachers = [teachers[1], teachers[2], teachers[8], teachers[3], milon];
  const classes: any[] = [];
  for (const [i, l] of levels.entries()) {
    const seq = await serial("classroom", "CR-", 4);
    classes.push(
      db.insert("class_sections", {
        classRoomId: seq, name: `Class ${l.n} - ${l.section}`, roomNumber: String(201 + i), capacity: 40, currentEnrollment: 0,
        departmentId: l.dept.id, courseId: l.course.id, classLevelId: l.level.id, shiftId: morning.id, classTeacherId: classTeachers[i].id,
        academicYear: String(year), semester: "Annual", status: "active",
      })
    );
  }
  const classSubjects = (n: number) => (n >= 9 ? ["BAN", "ENG", "MATH", "PHY", "CHEM", "ICT"] : n === 8 ? ["BAN", "ENG", "MATH", "SCI", "BGS", "ACC"] : ["BAN", "ENG", "MATH", "SCI", "BGS", "REL"]);
  for (const [i, c] of classes.entries()) {
    for (const code of classSubjects(levels[i].n)) {
      db.insert("subject_allocations", { classRoomId: c.id, subjectId: subjects[code].id, teacherId: teacherFor(code, levels[i].n).id, academicYearId: curYear.id });
    }
  }

  // ---- weekly routine (Saturday–Thursday, 5 periods) --------------------------------
  const DAYS = ["saturday", "sunday", "monday", "tuesday", "wednesday", "thursday"];
  const PERIODS = [["08:00", "08:45"], ["08:50", "09:35"], ["09:40", "10:25"], ["10:45", "11:30"], ["11:35", "12:15"]];
  for (const [ci, c] of classes.entries()) {
    const subs = classSubjects(levels[ci].n);
    for (const [di, day] of DAYS.entries()) {
      for (const [pi, [startTime, endTime]] of PERIODS.entries()) {
        const code = subs[(di + pi + ci) % subs.length];
        db.insert("timetable_entries", { classRoomId: c.id, teacherId: teacherFor(code, levels[ci].n).id, dayOfWeek: day, startTime, endTime, subject: subjects[code].name, subjectId: subjects[code].id, roomNumber: c.roomNumber, status: "active" });
      }
    }
  }

  // ---- students & guardians ----------------------------------------------------------
  const admissionDate = historyStart;
  const students: any[] = [];
  const guardianOf = new Map<string, any>();
  const admit = async (classIdx: number, p: { firstName: string; lastName: string; gender: string; email?: string; phone?: string; guardian: { firstName: string; lastName: string; phone: string; email?: string; relation: string } }, roll: number, fixedId?: string) => {
    const { student, guardian, guardianCreated } = await admitStudent(slug, {
      firstName: p.firstName, lastName: p.lastName, gender: p.gender, email: p.email, phone: p.phone,
      dateOfBirth: ymd(utc(year - (levels[classIdx].n + 6), between(0, 11), between(1, 28))),
      classRoomId: classes[classIdx].id, rollNumber: String(roll), academicYearId: curYear.id,
      guardian: p.guardian,
      extra: fixedId ? { id: fixedId } : {},
    });
    const home = address();
    db.update("students", student.id, {
      admissionDate, enrollmentDate: admissionDate, departmentId: levels[classIdx].dept.id, address: home,
      email: student.email || `${p.firstName.toLowerCase()}.${String(student.studentId).toLowerCase()}@student.demo.campusbaba.com`,
      phone: student.phone || p.guardian.phone,
      emergencyContact: emergency(`${p.guardian.firstName} ${p.guardian.lastName}`, p.guardian.relation, p.guardian.phone),
      medicalInfo: { bloodGroup: pick(["A+", "B+", "O+", "AB+", "A-", "O-"]), allergies: [], medications: [] },
    });
    if (guardian && guardianCreated) {
      db.update("guardians", guardian.id, {
        parentId: await serial("parent", "PAR-", 4),
        relationship: p.guardian.relation, occupation: pick(OCCUPATIONS), address: home,
        email: p.guardian.email || `${p.guardian.firstName.toLowerCase()}.${p.guardian.lastName.toLowerCase()}${between(10, 99)}@guardian.demo.campusbaba.com`,
      });
    }
    students.push({ ...db.get("students", student.id), classIdx });
    if (guardian) guardianOf.set(student.id, db.get("guardians", guardian.id));
    return db.get<any>("students", student.id)!;
  };

  // The demo logins: Tanvir (Class 10) and his sister Raisa (Class 7) share one guardian.
  const parentGuardian = { firstName: "Abdul", lastName: "Karim", phone: "+8801711000003", email: "parent@demo.campusbaba.com", relation: "father" };
  const tanvir = await admit(4, { firstName: "Tanvir", lastName: "Ahmed", gender: "male", email: "student@demo.campusbaba.com", phone: "+8801711000004", guardian: parentGuardian }, 1, `stu-1-${slug}`);
  await admit(1, { firstName: "Raisa", lastName: "Ahmed", gender: "female", guardian: parentGuardian }, 1);

  const perClass = 30;
  for (const [ci] of classes.entries()) {
    const already = students.filter((s) => s.classIdx === ci).length;
    for (let r = already + 1; r <= perClass; r++) {
      const female = chance(0.48);
      const lastName = pick(SURNAMES);
      await admit(ci, {
        firstName: female ? pick(FEMALE) : pick(MALE),
        lastName,
        gender: female ? "female" : "male",
        guardian: { firstName: pick(GUARDIAN_MALE), lastName, phone: phone(), relation: chance(0.8) ? "father" : "mother" },
      }, r);
    }
  }
  // Two former students so filters and status badges have something to show.
  db.update("students", students[students.length - 1].id, { status: "inactive", remarks: "Transferred to another school" });
  db.update("students", students[students.length - 7].id, { status: "suspended", remarks: "Disciplinary hearing pending" });
  const active = students.filter((s) => (db.get<any>("students", s.id)?.status || "active") === "active");

  // ---- logins (fixed ids so a reset keeps existing sessions valid) ----------------------
  const parentRow = guardianOf.get(tanvir.id);
  for (const email of Array.from(new Set(["superadmin@demo.campusbaba.com", `superadmin@${slug}.campusbaba.com`]))) login(`mem-superadmin-${email}`, email, "superadmin", superAdmin.id);
  login(`mem-admin-${slug}`, "admin@demo.campusbaba.com", "admin", principal.id);
  login(`mem-admin2-${slug}`, "admin@gmail.com", "admin", principal.id);
  login(`mem-teacher-${slug}`, "teacher@demo.campusbaba.com", "teacher", milon.id);
  login(`mem-parent-${slug}`, "parent@demo.campusbaba.com", "parent", parentRow.id);
  login(`mem-student-${slug}`, "student@demo.campusbaba.com", "student", tanvir.id);

  // ---- fees ------------------------------------------------------------------------------
  const heads = {
    tuition: db.insert("fee_heads", { name: "Tuition fee", code: "TUI", category: "tuition", isRefundable: false }),
    ict: db.insert("fee_heads", { name: "ICT lab fee", code: "ICT", category: "other", isRefundable: false }),
    exam: db.insert("fee_heads", { name: "Exam fee", code: "EXM", category: "exam", isRefundable: false }),
    session: db.insert("fee_heads", { name: "Session charge", code: "SES", category: "session", isRefundable: false }),
    transport: db.insert("fee_heads", { name: "Transport fee", code: "TRN", category: "transport", isRefundable: false }),
  };
  for (const [i, c] of classes.entries()) {
    db.insert("fee_structures", {
      name: `Class ${levels[i].n} monthly fee ${year}`, academicYearId: curYear.id, classRoomId: c.id,
      items: [{ feeHeadId: heads.tuition.id, amount: levels[i].fee }, ...(levels[i].n >= 8 ? [{ feeHeadId: heads.ict.id, amount: 200 }] : [])],
      frequency: "monthly", dueDay: 10, isActive: true,
    });
  }
  db.insert("fine_rules", { name: "Late payment fine", graceDays: 5, kind: "flat", amount: 50, maxAmount: 50, isActive: true });

  for (const m of months) {
    const before = new Set(db.all<any>("fee_invoices").map((i) => i.id));
    await generateInvoices({ periodDate: m, actorId: principal.id });
    for (const inv of db.all<any>("fee_invoices", (i) => !before.has(i.id))) db.update("fee_invoices", inv.id, { createdAt: m });
  }
  // Exam fees for the half-yearly and annual exams that fall inside the history window.
  for (const examMonth of months.filter((m) => [5, 10].includes(m.getUTCMonth()))) {
    for (const s of active) {
      const due = addDays(examMonth, 14);
      const lines = [{ feeHeadId: heads.exam.id, name: heads.exam.name, amount: levels[s.classIdx].n >= 9 ? 800 : 600, waived: 0 }];
      db.insert("fee_invoices", {
        invoiceNo: await serial("invoice", `INV-${examMonth.getUTCFullYear()}-`), key: null, studentId: s.id, structureId: null, period: "adhoc",
        lines, dueDate: due, note: examMonth.getUTCMonth() === 5 ? "Half-yearly examination fee" : "Annual examination fee",
        ...totals(lines, 0), status: statusOf(lines, 0), createdBy: principal.id, createdAt: examMonth,
      });
    }
  }

  // Payment behaviour: most pay on time, some late, a few build up dues, two have scholarships.
  type Profile = "punctual" | "late" | "irregular" | "defaulter";
  const profileOf = new Map<string, Profile>();
  for (const s of active) {
    const r = rand();
    profileOf.set(s.id, s.id === tanvir.id ? "punctual" : r < 0.66 ? "punctual" : r < 0.86 ? "late" : r < 0.95 ? "irregular" : "defaulter");
  }
  const scholars = active.filter((s) => s.id !== tanvir.id).slice(3, 5);
  for (const s of scholars) {
    for (const inv of db.all<any>("fee_invoices", (i) => i.studentId === s.id && i.structureId)) {
      addWaiver(inv.id, { kind: "percent", value: 50, feeHeadId: heads.tuition.id, reason: "Merit scholarship (50% tuition)" }, principal.id);
    }
  }

  const METHODS: Array<[string, number]> = [["cash", 0.44], ["bkash", 0.3], ["nagad", 0.12], ["bank", 0.08], ["card", 0.06]];
  const method = () => {
    let r = rand();
    for (const [m, p] of METHODS) if ((r -= p) <= 0) return m;
    return "cash";
  };
  const usedRefs = new Set<string>();
  const trxId = () => {
    for (;;) {
      const ref = Array.from({ length: 10 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(rand() * 32)]).join("");
      if (!usedRefs.has(ref)) {
        usedRefs.add(ref);
        return ref;
      }
    }
  };
  const collectors = [employees[1].id, principal.id];
  const receive = async (inv: any, amount: number, at: Date) => {
    const fresh = db.get<any>("fee_invoices", inv.id)!;
    const amt = round2(Math.min(amount, Number(fresh.balance)));
    if (amt <= 0) return;
    const m = method();
    const receipt = db.insert("receipts", {
      receiptNo: await serial("receipt", `RCPT-${at.getUTCFullYear()}-`), invoiceId: inv.id, studentId: inv.studentId, amount: amt, method: m,
      reference: m === "cash" ? null : trxId(), note: null, receivedBy: pick(collectors), receivedAt: at, voidedAt: null, createdAt: at,
    });
    db.insert("payment_allocations", { receiptId: receipt.id, invoiceId: inv.id, amount: amt, createdAt: at });
    const paid = round2(Number(fresh.paid || 0) + amt);
    db.update("fee_invoices", inv.id, { ...totals(fresh.lines || [], paid), status: statusOf(fresh.lines || [], paid) });
  };

  let paidAt: Date;
  for (const inv of db.all<any>("fee_invoices").sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))) {
    const profile = profileOf.get(inv.studentId);
    if (!profile) continue;
    const issued = new Date(inv.createdAt);
    const due = new Date(inv.dueDate);
    const ageDays = (today.getTime() - issued.getTime()) / DAY;
    switch (profile) {
      case "punctual":
        paidAt = addDays(issued, between(2, 12));
        break;
      case "late":
        paidAt = addDays(due, between(5, 40));
        break;
      case "irregular":
        if (chance(0.45)) continue;
        paidAt = addDays(due, between(10, 75));
        break;
      default:
        if (ageDays < 200 || chance(0.6)) continue;
        paidAt = addDays(due, between(20, 60));
    }
    if (paidAt.getTime() > now.getTime()) continue;
    const full = Number(inv.balance);
    if (profile !== "punctual" && chance(0.2)) {
      await receive(inv, round2(Math.round(full * 0.5)), paidAt);
      const rest = addDays(paidAt, between(15, 45));
      if (rest.getTime() <= now.getTime() && chance(0.7)) await receive(inv, full, rest);
    } else {
      await receive(inv, full, paidAt);
    }
  }
  // One voided receipt (keyed in twice by mistake) so the audit trail has an example.
  const someReceipt = db.all<any>("receipts", (r) => r.method === "cash")[3];
  if (someReceipt) {
    const { id: _id, tenant_id: _t, tenantId: _tid, updatedAt: _u, ...copy } = someReceipt;
    db.insert("receipts", { ...copy, receiptNo: await serial("receipt", `RCPT-${new Date(someReceipt.receivedAt).getUTCFullYear()}-`), voidedAt: addDays(new Date(someReceipt.receivedAt), 1), voidedBy: principal.id, voidReason: "Duplicate entry", createdAt: someReceipt.receivedAt });
  }

  // Legacy transport payments (shown on the Payments page and in "other income").
  const route1Riders = active.filter((_, i) => i % 6 === 0).slice(0, 8);
  for (const m of months.slice(-3)) {
    for (const s of route1Riders) {
      const due = addDays(m, 9);
      const isPaid = m.getTime() < thisMonth.getTime() || chance(0.5);
      db.insert("payments", {
        paymentId: await serial("payment", "PAY-", 4), studentId: s.id, courseId: levels[s.classIdx].course.id, amount: 1200,
        paymentType: "transport", paymentMethod: chance(0.5) ? "cash" : "online", transactionId: null, dueDate: due,
        paidDate: isPaid ? addDays(m, between(2, 12)) : null, paymentStatus: isPaid ? "paid" : due.getTime() < now.getTime() ? "overdue" : "pending",
        academicYear: String(m.getUTCFullYear()), semester: "Annual", remarks: "Route 1 (Mirpur – Campus)", createdBy: principal.id, createdAt: m,
      });
    }
  }

  // ---- expenses -----------------------------------------------------------------------------
  const staffAll = [...employees, ...teachers];
  const EXP = (category: string, subcategory: string, amount: number, date: Date, description: string, extra: Record<string, unknown> = {}) =>
    db.insert("expenses", { category, subcategory, amount, description, date, paymentMethod: "bank-transfer", status: "paid", approvedBy: principal.id, createdAt: date, ...extra });
  for (const m of months) {
    const y = m.getUTCFullYear();
    const mo = m.getUTCMonth();
    const isCurrent = m.getTime() === thisMonth.getTime();
    const summer = [3, 4, 5, 6, 7, 8].includes(mo);
    const label = m.toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
    // Salaries for the previous month are paid on the 1st–5th; the current month's are not due yet.
    if (!isCurrent || today.getUTCDate() >= 28) {
      for (const s of staffAll) {
        if (!s.salary) continue;
        EXP("salary", "Staff Salary", s.salary, utc(y, mo, Math.min(28, lastDayOfMonth(y, mo))), `${label} salary — ${s.firstName} ${s.lastName}`, { employeeId: s.id });
      }
    }
    EXP("fixed", "Rent", 35000, utc(y, mo, 5), `Campus rent — ${label}`);
    EXP("fixed", "Electricity", summer ? between(13000, 17500) : between(7500, 10500), utc(y, mo, 12), `DESCO bill — ${label}`);
    EXP("fixed", "Internet", 3500, utc(y, mo, 7), `Broadband (100 Mbps) — ${label}`);
    EXP("fixed", "Water", between(1200, 1800), utc(y, mo, 14), `WASA bill — ${label}`);
    EXP("fixed", "Security", 12000, utc(y, mo, 6), `Night security service — ${label}`);
    EXP("fixed", "Phone/Communication", between(1500, 2500), utc(y, mo, 9), `Mobile & SMS top-up — ${label}`, { paymentMethod: "cash" });
    if (chance(0.7)) EXP("other", "Maintenance", between(2500, 14000), utc(y, mo, between(10, 25)), pick(["Classroom fan repair", "Plumbing work, 2nd floor", "Whiteboard replacement", "Generator servicing", "Painting, science lab"]), { paymentMethod: "cash" });
    if (chance(0.6)) EXP("other", "Stationery", between(1800, 6500), utc(y, mo, between(3, 20)), "Chalk, markers, registers and printer paper", { paymentMethod: "cash" });
    if (mo === 1) EXP("other", "Events", 38000, utc(y, mo, 18), "Annual sports day");
    if (mo === 11) EXP("other", "Events", 22000, utc(y, mo, 15), "Victory Day programme");
    if (mo === 2) EXP("other", "Events", 15000, utc(y, mo, 25), "Independence Day programme");
  }
  // Current-month items waiting for approval, and one rejected claim.
  EXP("other", "Maintenance", 18500, addDays(today, -2), "AC servicing — computer lab", { status: "pending", approvedBy: null, paymentMethod: "cash" });
  EXP("other", "Stationery", 7200, addDays(today, -1), "Annual exam answer scripts", { status: "approved", paymentMethod: "cash" });
  EXP("other", "Events", 55000, addDays(today, -6), "Study tour proposal (not approved)", { status: "rejected", approvedBy: principal.id, remarks: "Over budget; resubmit with quotations" });

  // ---- attendance (last 30 school days, Friday off, Victory Day off) ----------------------------
  const schoolDays: Date[] = [];
  for (let d = today; schoolDays.length < 30; d = addDays(d, -1)) {
    const dow = d.getUTCDay();
    const holiday = d.getUTCMonth() === 11 && d.getUTCDate() === 16;
    if (dow !== 5 && !holiday) schoolDays.push(d);
  }
  const absentee = new Set(active.filter((_, i) => i % 11 === 5).map((s) => s.id));
  for (const d of schoolDays.reverse()) {
    const isToday = d.getTime() === today.getTime();
    for (const [ci, c] of classes.entries()) {
      if (isToday && ci > 2) continue; // today: only the first periods' registers are in
      for (const s of active.filter((x) => x.classIdx === ci)) {
        const r = rand();
        const pAbsent = absentee.has(s.id) ? 0.22 : 0.04;
        const status = r < pAbsent ? "absent" : r < pAbsent + 0.04 ? "late" : r < pAbsent + 0.05 ? "excused" : "present";
        db.insert("attendance_records", { studentId: s.id, classRoomId: c.id, date: d, status, markedBy: classTeachers[ci].id, remarks: status === "excused" ? "Medical leave" : undefined, createdAt: d });
      }
    }
  }

  // ---- exams & results ------------------------------------------------------------------------
  const grade = (pct: number) => (pct >= 80 ? "A+" : pct >= 70 ? "A" : pct >= 60 ? "A-" : pct >= 50 ? "B" : pct >= 40 ? "C" : pct >= 33 ? "D" : "F");
  const ability = new Map(active.map((s) => [s.id, 0.45 + rand() * 0.5]));
  ability.set(tanvir.id, 0.88);
  let examCount = 0;
  let markCount = 0;
  const makeExam = async (ci: number, code: string, name: string, examType: string, date: Date, status: string, withMarks: boolean, total = 100) => {
    const exam = db.insert("exams", {
      examId: await serial("exam", "EXM-", 4), name: `${name} — ${subjects[code].name}`, examType,
      courseId: levels[ci].course.id, classRoomId: classes[ci].id, subjectId: subjects[code].id, date, startTime: "10:00", endTime: total === 100 ? "13:00" : "10:40",
      totalMarks: total, passingMarks: Math.round(total * 0.33), status, resultStatus: withMarks ? "published" : "draft", createdBy: principal.id, createdAt: addDays(date, -20),
    });
    examCount++;
    if (!withMarks) return;
    for (const s of active.filter((x) => x.classIdx === ci)) {
      const pct = Math.max(18, Math.min(99, Math.round((ability.get(s.id)! + (rand() - 0.5) * 0.25) * 100)));
      const marks = Math.round((pct / 100) * total);
      db.insert("exam_marks", { examId: exam.id, studentId: s.id, marksObtained: marks, grade: grade((marks / total) * 100), status: "published", evaluatedBy: teacherFor(code, levels[ci].n).id, evaluatedAt: addDays(date, 7), createdAt: addDays(date, 7) });
      markCount++;
    }
  };
  const halfYearly = months.find((m) => m.getUTCMonth() === 5);
  const annualStart = utc(year, 10, 20);
  for (const [ci] of classes.entries()) {
    const subs = classSubjects(levels[ci].n);
    for (const [si, code] of subs.entries()) {
      if (halfYearly) await makeExam(ci, code, "Half-Yearly Examination", "midterm", addDays(halfYearly, 7 + si * 2), "completed", true);
      const annualDate = addDays(annualStart, si * 2);
      const annualDone = annualDate.getTime() + 10 * DAY < now.getTime();
      await makeExam(ci, code, `Annual Examination ${year}`, "final", annualDate, annualDate.getTime() < now.getTime() ? "completed" : "scheduled", annualDone);
    }
    // A class test last month (marks out of 20) and an upcoming one.
    await makeExam(ci, subs[2], "Class Test 3", "quiz", addDays(today, -24), "completed", true, 20);
    await makeExam(ci, subs[0], "Class Test 4", "quiz", addDays(today, 9), "scheduled", false, 20);
  }
  await makeExam(4, "MATH", `SSC Pre-Test ${year + 1}`, "midterm", addDays(today, 24), "scheduled", false);
  await makeExam(4, "PHY", `SSC Pre-Test ${year + 1}`, "midterm", addDays(today, 26), "scheduled", false);

  // ---- notices ------------------------------------------------------------------------------
  const NOTICES: Array<[string, string, string, number, string, string[]]> = [
    ["Winter vacation", "The institution will remain closed for winter vacation from 24 December. Classes resume on 2 January. Have a safe holiday!", "holiday", -1, "high", ["all"]],
    [`Annual examination ${year} results`, "Results of the annual examination will be published on the portal. Guardians can download the marksheet from the parent portal.", "exam", -3, "high", ["student", "parent"]],
    ["Victory Day programme", "All students must attend the Victory Day programme on 16 December at 8:00 AM in school uniform.", "event", -8, "medium", ["all"]],
    ["Fee payment reminder", "Monthly fees are due by the 10th. A late fine of ৳50 applies after the grace period. Pay at the counter or online with bKash/Nagad.", "general", -12, "medium", ["parent"]],
    ["Parent–teacher meeting", "A parent–teacher meeting for Classes 9 and 10 will be held on Saturday at 10:00 AM to discuss SSC preparation.", "academic", -15, "medium", ["parent", "teacher"]],
    ["Staff meeting", "All teachers are requested to attend the staff meeting on Thursday at 1:00 PM in the conference room.", "general", -20, "low", ["teacher", "employee"]],
  ];
  for (const [title, content, category, offset, priority, targetAudience] of NOTICES) {
    const publishDate = addDays(today, offset);
    db.insert("notices", { title, content, category, publishDate, expiryDate: addDays(publishDate, 30), targetAudience, priority, status: "published", createdBy: principal.id, createdByModel: "Employee", createdAt: publishDate });
  }
  db.insert("notices", { title: "Science fair (draft)", content: "Draft announcement for the inter-class science fair in February.", category: "event", publishDate: addDays(today, 10), targetAudience: ["all"], priority: "low", status: "draft", createdBy: principal.id, createdByModel: "Employee" });

  // ---- admissions CRM ------------------------------------------------------------------------
  const STAGES = ["new", "new", "new", "contacted", "contacted", "contacted", "visited", "visited", "test_scheduled", "test_scheduled", "admitted", "admitted", "admitted", "lost", "lost", "new", "contacted", "visited"];
  const SOURCES = ["walk_in", "phone", "facebook", "website", "referral", "sms_campaign"];
  for (const [i, stage] of STAGES.entries()) {
    const female = chance(0.5);
    const created = addDays(today, -between(1, 80));
    const open = !["admitted", "lost"].includes(stage);
    const lead = db.insert("leads", {
      studentName: `${female ? pick(FEMALE) : pick(MALE)} ${pick(SURNAMES)}`, guardianName: `${pick(GUARDIAN_MALE)} ${pick(SURNAMES)}`,
      phone: phone(), source: pick(SOURCES), classLevelId: levels[i % 5].level.id, assignedTo: principal.id, stage,
      followUpAt: open ? addDays(today, between(-3, 6)) : null, notes: pick(["Wants morning shift", "Asked about transport", "Sibling already studying here", "Interested in science group", "Asked about scholarship"]),
      createdBy: principal.id, createdAt: created, lastActivityAt: addDays(created, 2), ...(stage === "lost" ? { lostReason: pick(["Fees too high", "Chose another school", "Moved away"]) } : {}),
    });
    db.insert("lead_activities", { leadId: lead.id, type: "call", note: "Initial call — shared fee structure and admission dates", byUserId: `mem-admin-${slug}`, at: addDays(created, 1), createdAt: addDays(created, 1) });
    if (stage !== "new" && stage !== "contacted") db.insert("lead_activities", { leadId: lead.id, type: "visit", note: "Guardian visited the campus with the student", byUserId: `mem-admin-${slug}`, at: addDays(created, 4), createdAt: addDays(created, 4) });
  }

  // ---- coaching batches --------------------------------------------------------------------------
  const batch1 = db.insert("coaching_batches", { name: `SSC ${year + 1} Special Care — Science`, batchCode: `SSC-${String(year + 1).slice(2)}-SC`, teacherId: milon.id, subjectIds: [subjects.PHY.id, subjects.MATH.id], capacity: 30, monthlyFee: 1500, feeModel: "monthly", startDate: ymd(addDays(today, -120)), room: "Lab 1", admissionOpen: true, status: "active" });
  const batch2 = db.insert("coaching_batches", { name: "English Spoken & Grammar", batchCode: "ENG-SPK-A", teacherId: teacherFor("ENG").id, subjectIds: [subjects.ENG.id], capacity: 25, monthlyFee: 1000, feeModel: "monthly", startDate: ymd(addDays(today, -60)), room: "204", admissionOpen: true, status: "active" });
  for (const s of active.filter((x) => x.classIdx >= 3).slice(0, 14)) db.insert("batch_enrollments", { batchId: batch1.id, studentId: s.id, status: "active", enrolledAt: addDays(today, -between(20, 110)) });
  for (const s of active.filter((x) => x.classIdx <= 2).slice(0, 9)) db.insert("batch_enrollments", { batchId: batch2.id, studentId: s.id, status: "active", enrolledAt: addDays(today, -between(10, 55)) });
  for (const d of [0, 2, 4]) db.insert("batch_schedules", { batchId: batch1.id, dayOfWeek: d, startsAt: "16:00", endsAt: "17:30", teacherId: milon.id, subjectId: subjects.PHY.id, room: "Lab 1" });
  for (const d of [1, 3]) db.insert("batch_schedules", { batchId: batch2.id, dayOfWeek: d, startsAt: "15:30", endsAt: "16:30", teacherId: teacherFor("ENG").id, subjectId: subjects.ENG.id, room: "204" });

  // ---- library --------------------------------------------------------------------------------------
  const BOOKS: Array<[string, string, string, number]> = [
    ["Pather Panchali", "Bibhutibhushan Bandyopadhyay", "literature", 4], ["Gitanjali", "Rabindranath Tagore", "literature", 3], ["Agnibina", "Kazi Nazrul Islam", "literature", 3],
    ["Lalsalu", "Syed Waliullah", "literature", 5], ["Himu", "Humayun Ahmed", "fiction", 6], ["Feluda Samagra", "Satyajit Ray", "fiction", 2],
    ["A Brief History of Time", "Stephen Hawking", "science", 2], ["Concepts of Physics", "H. C. Verma", "science", 4], ["Higher Mathematics (SSC)", "NCTB", "textbook", 10],
    ["English Grammar in Use", "Raymond Murphy", "language", 5], ["The Old Man and the Sea", "Ernest Hemingway", "fiction", 3], ["Muktijuddher Itihas", "Muntassir Mamoon", "history", 4],
    ["Oxford Advanced Learner's Dictionary", "Oxford", "reference", 2], ["Bangladesh Atlas", "BBS", "reference", 2], ["ICT for SSC", "NCTB", "textbook", 8],
  ];
  const books = [];
  for (const [i, [title, author, category, copies]] of BOOKS.entries()) books.push(db.insert("library_books", { barcode: `LIB-${String(1001 + i)}`, title, author, category, total_copies: copies, available_copies: copies, shelf: `${String.fromCharCode(65 + (i % 5))}-${1 + Math.floor(i / 5)}` }));
  for (const [i, s] of active.slice(5, 15).entries()) {
    const book = books[i % books.length];
    const issued = addDays(today, -between(3, 30));
    const due = addDays(issued, 14);
    const returned = i < 3;
    db.update("library_books", book.id, { available_copies: Number(db.get<any>("library_books", book.id)!.available_copies) - (returned ? 0 : 1) });
    db.insert("library_loans", { book_id: book.id, borrower_student_id: s.id, due_date: ymd(due), issued_at: issued, fine_amount: 0, status: returned ? "returned" : "issued", returned_at: returned ? addDays(issued, 10) : null, issued_by: `mem-admin-${slug}`, createdAt: issued });
  }

  // ---- HR ---------------------------------------------------------------------------------------------
  const casual = db.insert("leave_types", { name: "Casual leave", code: "CL", daysPerYear: 10, paid: true, isActive: true });
  const sick = db.insert("leave_types", { name: "Sick leave", code: "SL", daysPerYear: 14, paid: true, isActive: true });
  db.insert("leave_types", { name: "Unpaid leave", code: "UL", daysPerYear: 0, paid: false, isActive: true });
  const leave = (staffId: string, type: any, from: Date, days: number, reason: string, status: string) =>
    db.insert("leave_requests", { staffId, leaveTypeId: type.id, from: ymd(from), to: ymd(addDays(from, days - 1)), days, reason, paid: true, status, requestedBy: staffId, ...(status !== "pending" ? { decidedBy: principal.id, decidedAt: addDays(from, -2) } : {}), createdAt: addDays(from, -4) });
  leave(teachers[1].id, casual, addDays(today, -40), 2, "Family wedding", "approved");
  leave(teachers[4].id, sick, addDays(today, -12), 3, "Fever (doctor's note attached)", "approved");
  leave(milon.id, casual, addDays(today, 5), 1, "Personal work at the passport office", "pending");
  leave(employees[3].id, casual, addDays(today, 3), 2, "Visiting village home", "pending");
  leave(teachers[6].id, casual, addDays(today, -20), 4, "Trip", "rejected");
  for (const s of staffAll) {
    db.insert("salary_structures", {
      staffId: s.id, basic: Math.round(s.salary * 0.6), effectiveFrom: `${year}-01-01`, isActive: true, mfsNumber: chance(0.4) ? phone() : undefined,
      allowances: [{ name: "House rent", amount: Math.round(s.salary * 0.3), kind: "flat" }, { name: "Medical", amount: Math.round(s.salary * 0.1), kind: "flat" }],
      deductions: [],
    });
  }
  for (const d of schoolDays.slice(-10)) {
    for (const s of staffAll) {
      const r = rand();
      const status = r < 0.04 ? "absent" : r < 0.1 ? "late" : "present";
      db.insert("staff_attendance", { staffId: s.id, date: ymd(d), status, checkIn: status === "late" ? "08:25" : status === "present" ? "07:50" : undefined, checkOut: status === "absent" ? undefined : "15:30", markedBy: `mem-admin-${slug}` });
    }
  }

  // ---- transport & hostel ---------------------------------------------------------------------------
  const route1 = db.insert("transport_routes", { route_code: "R1", name: "Mirpur – Campus", monthly_fee: 1200, status: "active" });
  const route2 = db.insert("transport_routes", { route_code: "R2", name: "Uttara – Campus", monthly_fee: 1500, status: "active" });
  [["Mirpur 10", "06:55"], ["Mirpur 2", "07:05"], ["Shyamoli", "07:15"]].forEach(([name, t], i) => db.insert("transport_stops", { route_id: route1.id, name, sequence: i + 1, pickup_time: t, drop_time: "12:45" }));
  [["Uttara Sector 7", "06:45"], ["Airport", "07:00"], ["Banani", "07:15"]].forEach(([name, t], i) => db.insert("transport_stops", { route_id: route2.id, name, sequence: i + 1, pickup_time: t, drop_time: "13:00" }));
  db.insert("transport_vehicles", { registration_no: "DHAKA METRO-JA-11-2345", capacity: 30, route_id: route1.id, driver_name: "Kashem Ali", driver_phone: phone(), helper_name: "Shamim", fitness_expiry: ymd(addDays(today, 140)), tax_token_expiry: ymd(addDays(today, 25)), status: "active" });
  db.insert("transport_vehicles", { registration_no: "DHAKA METRO-JA-14-7788", capacity: 30, route_id: route2.id, driver_name: "Hanif Mia", driver_phone: phone(), fitness_expiry: ymd(addDays(today, 300)), tax_token_expiry: ymd(addDays(today, 200)), status: "active" });
  for (const s of route1Riders) db.insert("transport_assignments", { student_id: s.id, route_id: route1.id, monthly_fee: 1200, status: "active", start_date: ymd(historyStart) });
  const rooms = [["Boys hostel", "B-101", "male"], ["Boys hostel", "B-102", "male"], ["Girls hostel", "G-101", "female"]].map(([building_name, room_number, gender_policy]) =>
    db.insert("hostel_rooms", { building_name, room_number, gender_policy, bed_capacity: 4, occupied_beds: 0, monthly_seat_rent: 3500 })
  );
  const boarders = active.filter((st) => st.classIdx >= 3 && !route1Riders.includes(st));
  for (const room of rooms) {
    const residents = boarders.filter((st) => (db.get<any>("students", st.id)?.gender || "male") === room.gender_policy).splice(0, room.gender_policy === "female" ? 2 : 3);
    residents.forEach((st, bed) => {
      boarders.splice(boarders.indexOf(st), 1);
      db.insert("hostel_allocations", { student_id: st.id, room_id: room.id, bed_number: String(bed + 1), allocated_date: ymd(historyStart), status: "active" });
    });
    db.update("hostel_rooms", room.id, { occupied_beds: residents.length });
  }

  // ---- communication --------------------------------------------------------------------------------
  db.insert("sms_templates", { name: "Fee reminder", body: "Dear guardian, {student}'s fee of ৳{amount} is due on {due}. Please pay at the counter or via bKash. — {school}", category: "fees", isActive: true });
  db.insert("sms_templates", { name: "Absence alert", body: "{student} was absent today ({date}). Please contact the class teacher if this is unexpected. — {school}", category: "attendance", isActive: true });
  db.insert("sms_templates", { name: "Result published", body: "Results of {exam} are published. Log in to the parent portal to see {student}'s marksheet. — {school}", category: "exam", isActive: true });
  db.insert("sms_templates", { name: "Holiday notice", body: "The institution will remain closed on {date} for {reason}. — {school}", category: "general", isActive: true });

  return {
    tenant: slug,
    students: db.all("students").length,
    teachers: teachers.length,
    invoices: db.all("fee_invoices").length,
    receipts: db.all("receipts").length,
    expenses: db.all("expenses").length,
    attendance: db.all("attendance_records").length,
    exams: examCount,
    marks: markCount,
  };
}
