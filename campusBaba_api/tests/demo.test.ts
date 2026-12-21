import assert from "assert";
import { TestSuite, httpRequest } from "./harness";
import { container } from "../src/composition/container";
import { RlsTenantStore } from "../src/infrastructure/persistence/postgres/rlsTransaction";
import { startServer } from "./modules.test";
import { DEMO_PASSWORD, isDemoTenant, resetDemoTenant } from "../src/seed/demoData";

/** Demo workspace: seed volume and determinism, logins, scoping, sequences, reset guards. */
const DEMO = "demo";
const inDemo = <R>(fn: () => R): R => RlsTenantStore.runWithTenantContext({ tenantId: DEMO, tenantSlug: DEMO }, fn);
const count = (table: any, pred?: (r: any) => boolean) => inDemo(() => container.rlsStore.findMany<any>(table, pred).length);

export async function runDemoTests(t: TestSuite) {
  const { server } = await startServer();
  const port = (server.address() as any).port as number;
  const call = (method: string, path: string, token?: string, body?: unknown, tenant = DEMO) =>
    httpRequest(port, { method, path, headers: { Host: `${tenant}.campusbaba.com`, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body });
  const login = async (email: string) => {
    const r = await call("POST", "/api/v1/auth/login", undefined, { email, password: DEMO_PASSWORD });
    assert.strictEqual(r.status, 200, `${email}: ${JSON.stringify(r.body)}`);
    return r.body.data.token as string;
  };

  try {
    await t.run("Demo", "Seed fills every module and is identical on every reset", async () => {
      assert.ok(isDemoTenant(DEMO) && !isDemoTenant("dhakamodel"), "only DEMO_TENANTS are resettable");
      const first = await resetDemoTenant(DEMO);
      assert.strictEqual(first.students, 150);
      assert.strictEqual(first.teachers, 9);
      assert.ok(first.invoices >= 1800, `invoices: ${first.invoices}`);
      assert.ok(first.receipts >= 1500, `receipts: ${first.receipts}`);
      assert.ok(first.attendance >= 4000, `attendance: ${first.attendance}`);
      assert.ok(first.exams >= 40 && first.marks >= 1500, `exams ${first.exams}, marks ${first.marks}`);
      for (const table of ["expenses", "notices", "leads", "lead_activities", "coaching_batches", "batch_enrollments", "library_books", "library_loans", "leave_requests", "staff_attendance", "salary_structures", "transport_routes", "hostel_allocations", "sms_templates", "timetable_entries", "subject_allocations", "payments", "waivers"]) {
        assert.ok(count(table) > 0, `${table} has demo rows`);
      }
      const collected = inDemo(() => container.rlsStore.findMany<any>("receipts", (r) => !r.voidedAt).reduce((s, r) => s + r.amount, 0));
      const second = await resetDemoTenant(DEMO);
      const { durationMs: _a, ...a } = first;
      const { durationMs: _b, ...b } = second;
      assert.deepStrictEqual(b, a, "a reset reproduces the same data");
      const again = inDemo(() => container.rlsStore.findMany<any>("receipts", (r) => !r.voidedAt).reduce((s, r) => s + r.amount, 0));
      assert.strictEqual(again, collected);
      assert.strictEqual(count("students", (s) => s.studentId === "STU-0001"), 1, "codes are unique");
    });

    await t.run("Demo", "Every demo login works and sees its own scope", async () => {
      const admin = await login("admin@demo.campusbaba.com");
      const students = await call("GET", "/api/v1/students?limit=200", admin);
      assert.strictEqual(students.status, 200);
      assert.ok(students.body.data.length >= 100, `admin sees ${students.body.data.length}`);

      const parent = await login("parent@demo.campusbaba.com");
      const children = await call("GET", "/api/v1/students?limit=100", parent);
      assert.strictEqual(children.status, 200);
      assert.deepStrictEqual(children.body.data.map((s: any) => s.firstName).sort(), ["Raisa", "Tanvir"], "guardian sees both children");

      const teacher = await login("teacher@demo.campusbaba.com");
      const mine = await call("GET", "/api/v1/students?limit=200", teacher);
      assert.strictEqual(mine.status, 200);
      assert.ok(mine.body.data.length > 0 && mine.body.data.length < students.body.data.length, "teacher sees only assigned classes");

      await login("student@demo.campusbaba.com");
      await login("superadmin@demo.campusbaba.com");
    });

    await t.run("Demo", "New records continue the seeded sequences (no duplicate codes)", async () => {
      const admin = await login("admin@demo.campusbaba.com");
      const cls = inDemo(() => container.rlsStore.findMany<any>("class_sections")[0]);
      const res = await call("POST", "/api/v1/students", admin, { firstName: "New", lastName: "Student", email: "new.student@demo.test", phone: "01700000999", dateOfBirth: "2014-02-02", gender: "female", classRoomId: cls.id, address: { street: "Road 1", city: "Dhaka", state: "Dhaka", zipCode: "1216", country: "Bangladesh" }, emergencyContact: { name: "Guardian", relationship: "father", phone: "01700000998" } });
      assert.strictEqual(res.status, 201, JSON.stringify(res.body));
      assert.strictEqual(res.body.data.studentId, "STU-0151");
    });

    await t.run("Demo", "Seeded records can be edited and deleted like any other", async () => {
      const admin = await login("admin@demo.campusbaba.com");
      const stu = inDemo(() => container.rlsStore.findMany<any>("students", (s) => s.studentId === "STU-0010")[0]);
      const { id: _i, _id: _u, tenant_id: _t, tenantId: _ti, createdAt: _c, updatedAt: _up, studentId: _s, ...editable } = stu;
      const up = await call("PUT", `/api/v1/students/${stu.id}`, admin, { ...editable, dateOfBirth: String(stu.dateOfBirth).slice(0, 10), phone: "01799999999" });
      assert.strictEqual(up.status, 200, JSON.stringify(up.body));
      assert.strictEqual(up.body.data.phone, "01799999999");

      const exp = inDemo(() => container.rlsStore.findMany<any>("expenses", (e) => e.status === "pending")[0]);
      const upExp = await call("PUT", `/api/v1/expenses/${exp.id}`, admin, { status: "approved" });
      assert.strictEqual(upExp.status, 200, JSON.stringify(upExp.body));
      assert.strictEqual((await call("DELETE", `/api/v1/expenses/${exp.id}`, admin)).status, 200);

      const notice = inDemo(() => container.rlsStore.findMany<any>("notices", (n) => n.status === "draft")[0]);
      assert.strictEqual((await call("DELETE", `/api/v1/notices/${notice.id}`, admin)).status, 200);
      const created = await call("POST", "/api/v1/notices", admin, { title: "Demo notice", content: "Created during the demo", category: "general", targetAudience: ["all"], createdByModel: "Employee", status: "published" });
      assert.strictEqual(created.status, 201, JSON.stringify(created.body));
    });

    await t.run("Demo", "Analytics on demo data are consistent", async () => {
      const admin = await login("admin@demo.campusbaba.com");
      const fin = (await call("GET", "/api/v1/analytics/finance?months=12", admin)).body.data;
      const months = fin.series.filter((s: any) => s.billed > 0).length;
      assert.ok(months >= 11, `billing in ${months} of 12 months`);
      assert.ok(fin.kpis.collected12m > 0 && fin.kpis.expenses12m > 0 && fin.kpis.outstanding > 0);
      assert.ok(fin.kpis.operatingMargin12m > 5 && fin.kpis.operatingMargin12m < 40, `operating margin ${fin.kpis.operatingMargin12m}% should look like a viable school`);
      assert.ok(fin.kpis.collectionRate12m > 60 && fin.kpis.collectionRate12m < 100, `collection rate ${fin.kpis.collectionRate12m}`);
      const aging = fin.aging.reduce((s: number, a: any) => s + a.amount, 0);
      assert.ok(Math.abs(aging - fin.kpis.outstanding) < 0.01, "aging adds up to outstanding");
      assert.ok(fin.aging.find((a: any) => a.bucket === "90+").amount > 0, "some long-overdue dues exist");
      assert.ok(fin.methodMix.length >= 4 && fin.expenseByCategory.length >= 3);
      const ov = (await call("GET", "/api/v1/analytics/overview", admin)).body.data;
      assert.ok(ov.attendance.avg30 > 80 && ov.attendance.avg30 < 100, `attendance ${ov.attendance.avg30}`);
      assert.ok(ov.admissions.funnel.find((f: any) => f.stage === "test_scheduled").count > 0, "funnel uses the real lead stages");
      assert.ok(ov.admissions.followUpsDue > 0, "follow-ups due are counted");
    });

    await t.run("Demo", "Reset endpoint: demo only, admins only, explicit confirmation", async () => {
      const admin = await login("admin@demo.campusbaba.com");
      const teacher = await login("teacher@demo.campusbaba.com");
      const st = await call("GET", "/api/v1/demo/status", admin);
      assert.strictEqual(st.status, 200);
      assert.strictEqual(st.body.data.isDemo, true);
      assert.strictEqual((await call("POST", "/api/v1/demo/reset", teacher, { confirm: DEMO })).status, 403, "teachers cannot reset");
      assert.strictEqual((await call("POST", "/api/v1/demo/reset", admin, {})).status, 400, "confirmation required");
      const ok = await call("POST", "/api/v1/demo/reset", admin, { confirm: DEMO });
      assert.strictEqual(ok.status, 200, JSON.stringify(ok.body));
      assert.strictEqual(ok.body.data.students, 150, "the student added above is gone after the reset");
      assert.strictEqual((await call("GET", "/api/v1/students?limit=1", admin)).status, 200, "the admin's session survives the reset");

      const realAdmin = container.invitationAuth.issueSessionTokens({ id: "dm-admin", email: "a@dm.test", role: "admin", referenceId: "x", tenantId: "dhakamodel" } as any).accessToken;
      const refused = await call("POST", "/api/v1/demo/reset", realAdmin, { confirm: "dhakamodel" }, "dhakamodel");
      assert.strictEqual(refused.status, 403, "a real school can never be reset");
      assert.ok(count("students") >= 150);
    });
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }
}
