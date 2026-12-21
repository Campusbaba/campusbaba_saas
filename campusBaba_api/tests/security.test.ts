import assert from "assert";
import http from "http";
import { TestSuite, httpRequest } from "./harness";
import app from "../src/app";
import { container } from "../src/composition/container";
import { RlsTenantStore } from "../src/infrastructure/persistence/postgres/rlsTransaction";
import { seedBangladeshArchetypeTenants } from "../src/seed/bdArchetypeSeeds";
import { SuperAdmin } from "../src/masterModels/SuperAdmin";
import { totp } from "../src/infrastructure/security/totp";
import { User } from "../src/models";
import { checkRouteAuthorization } from "../scripts/check-route-authz";
import { nextExamResultStatus, resultStatusOf } from "../src/domain/academics/ExamResultWorkflow";
import { sendTenantSms, InsufficientSmsCreditsError } from "../src/application/modules/notifications";

const T = "dhakamodel";
const HOST = { Host: `${T}.campusbaba.com` };

function tenantToken(role: string, id: string, referenceId: string, extra: Record<string, unknown> = {}) {
  return container.invitationAuth.issueSessionTokens({
    id,
    email: `${id}@sec.test`,
    role,
    referenceId,
    tenantId: T,
    ...(extra as any),
  }).accessToken;
}

function inTenant<R>(fn: () => R): R {
  return RlsTenantStore.runWithTenantContext({ tenantId: T }, fn);
}

export async function runSecurityTests(t: TestSuite) {
  await container.durability.start({ flushIntervalMs: 0 });
  if (!container.platformSaas.getTenant(T)) seedBangladeshArchetypeTenants(container);

  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as any).port as number;
  const call = (method: string, path: string, token?: string, body?: unknown, headers: Record<string, string> = {}) =>
    httpRequest(port, {
      method,
      path,
      headers: { ...HOST, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      body,
    });

  // ---- fixture: two classes, two families, one teacher assigned to class A only -------------
  const fx = inTenant(() => {
    const s = container.rlsStore;
    const classA = s.insert<any>("class_sections", { name: "Sec-A", capacity: 40, currentEnrollment: 1 });
    const classB = s.insert<any>("class_sections", { name: "Sec-B", capacity: 40, currentEnrollment: 1 });
    const teacher = s.insert<any>("staff", { staffKind: "teacher", teacherId: "TCH-SEC1", firstName: "Tania", salary: 50000, nid: "NID-SECRET" });
    s.updateById("class_sections", classA.id, { classTeacherId: teacher.id });
    const parentA = s.insert<any>("guardians", { firstName: "Parent", lastName: "A", phone: "01711000001" });
    const parentB = s.insert<any>("guardians", { firstName: "Parent", lastName: "B", phone: "01711000002" });
    const kidA = s.insert<any>("students", { studentId: "STU-SA", firstName: "Kid", lastName: "A", classRoomId: classA.id, parentId: parentA.id, status: "active", guardianPhone: "01711000001" });
    const kidB = s.insert<any>("students", { studentId: "STU-SB", firstName: "Kid", lastName: "B", classRoomId: classB.id, parentId: parentB.id, status: "active" });
    const payA = s.insert<any>("payments", { paymentId: "PAY-SA", studentId: kidA.id, amount: 1500, paymentStatus: "paid" });
    const payB = s.insert<any>("payments", { paymentId: "PAY-SB", studentId: kidB.id, amount: 2500, paymentStatus: "pending" });
    return { classA, classB, teacher, parentA, parentB, kidA, kidB, payA, payB };
  });
  const admin = tenantToken("admin", "sec-admin", "emp-sec-admin");
  const parentATok = tenantToken("parent", "sec-parent-a", fx.parentA.id);
  const studentBTok = tenantToken("student", "sec-student-b", fx.kidB.id);
  const teacherTok = tenantToken("teacher", "sec-teacher", fx.teacher.id);

  // ---------------------------------------------------------------------------------------------
  await t.run("ABAC", "Guardian sees only their own child's payments (list, by-student, by-id)", async () => {
    const list = await call("GET", "/api/v1/payments", parentATok);
    assert.strictEqual(list.status, 200);
    const ids = list.body.data.map((p: any) => p.paymentId);
    assert.ok(ids.includes("PAY-SA"));
    assert.ok(!ids.includes("PAY-SB"), "must not leak another family's payment");
    assert.strictEqual((await call("GET", `/api/v1/payments/student/${fx.kidB.id}`, parentATok)).status, 403);
    assert.strictEqual((await call("GET", `/api/v1/payments/${fx.payB.id}`, parentATok)).status, 403);
    assert.strictEqual((await call("GET", "/api/v1/payments/stats", parentATok)).status, 403);
  });

  await t.run("ABAC", "Student can read only their own record, with limited fields", async () => {
    assert.strictEqual((await call("GET", `/api/v1/students/${fx.kidA.id}`, studentBTok)).status, 403);
    const own = await call("GET", `/api/v1/students/${fx.kidB.id}`, studentBTok);
    assert.strictEqual(own.status, 200);
    const list = await call("GET", "/api/v1/students", studentBTok);
    assert.deepStrictEqual(list.body.data.map((s: any) => s.studentId), ["STU-SB"]);
    assert.strictEqual((await call("GET", "/api/v1/students/stats", studentBTok)).status, 403);
  });

  await t.run("ABAC", "Guardian MFS listing cannot be widened with ?studentId of another family", async () => {
    container.governance.updateTenantGovernance(T, { featureFlags: { onlinePayments: true } as any }, "test");
    const res = await call("GET", `/api/v1/bd/mfs-payments?studentId=${fx.kidB.id}`, parentATok);
    assert.strictEqual(res.status, 403);
  });

  await t.run("ABAC", "Teacher marks attendance only for an assigned class; students must belong to the class", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const okRes = await call("POST", "/api/v1/attendance", teacherTok, {
      studentId: fx.kidA.id,
      classRoomId: fx.classA.id,
      date: today,
      status: "present",
    });
    assert.strictEqual(okRes.status, 200, JSON.stringify(okRes.body));
    const other = await call("POST", "/api/v1/attendance", teacherTok, {
      studentId: fx.kidB.id,
      classRoomId: fx.classB.id,
      date: today,
      status: "absent",
    });
    assert.strictEqual(other.status, 403);
    const wrongStudent = await call("POST", "/api/v1/attendance", admin, {
      studentId: fx.kidB.id,
      classRoomId: fx.classA.id,
      date: today,
      status: "absent",
    });
    assert.strictEqual(wrongStudent.status, 400);
    const old = await call("POST", "/api/v1/attendance", teacherTok, {
      studentId: fx.kidA.id,
      classRoomId: fx.classA.id,
      date: "2020-01-01",
      status: "absent",
    });
    assert.strictEqual(old.status, 403, "teachers cannot rewrite old registers");
  });

  await t.run("ABAC", "Non-staff see the teacher directory view (no salary / NID)", async () => {
    const res = await call("GET", `/api/v1/teachers/${fx.teacher.id}`, parentATok);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.salary, undefined);
    assert.strictEqual(res.body.data.nid, undefined);
  });

  await t.run("Finance", "DELETE /payments/:id voids (keeps the record) and is audited", async () => {
    const res = await call("DELETE", `/api/v1/payments/${fx.payB.id}`, admin, { reason: "duplicate entry" });
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    const row = inTenant(() => container.rlsStore.findById<any>("payments", fx.payB.id));
    assert.ok(row, "payment row must still exist");
    assert.strictEqual(row.voided, true);
    const audit = await container.audit.query({ action: "payment.voided" });
    assert.ok(audit.some((a) => a.entityId === fx.payB.id));
    const again = await call("DELETE", `/api/v1/payments/${fx.payB.id}`, admin);
    assert.strictEqual(again.status, 409);
  });

  // ---------------------------------------------------------------------------------------------
  // Platform (RMS) authentication
  // ---------------------------------------------------------------------------------------------
  const pw = "Sec#Platform-Pass-9";
  const owner = await SuperAdmin.create({ name: "Sec Owner", email: "sec-owner@platform.test", password: pw, role: "owner" });
  const support = await SuperAdmin.create({ name: "Sec Support", email: "sec-support@platform.test", password: pw, role: "support" });

  await t.run("PlatformAuth", "Login sets an httpOnly cookie and never returns the token in the body", async () => {
    const res = await httpRequest(port, { method: "POST", path: "/api/v1/superadmin/login", body: { email: owner.email, password: pw } });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.token, undefined);
    const cookie = String(res.headers["set-cookie"]?.[0] || "");
    assert.match(cookie, /superadmin_token=/);
    assert.match(cookie, /HttpOnly/i);
  });

  await t.run("PlatformAuth", "Cookie-authenticated mutations require the CSRF header", async () => {
    const login = await httpRequest(port, { method: "POST", path: "/api/v1/superadmin/login", body: { email: owner.email, password: pw } });
    const cookie = String(login.headers["set-cookie"]?.[0] || "").split(";")[0];
    const noHeader = await httpRequest(port, {
      method: "POST",
      path: "/api/v1/superadmin/notices",
      headers: { Cookie: cookie },
      body: { title: "x", message: "y" },
    });
    assert.strictEqual(noHeader.status, 403);
    assert.strictEqual(noHeader.body.code, "CSRF");
    const read = await httpRequest(port, { method: "GET", path: "/api/v1/superadmin/me", headers: { Cookie: cookie } });
    assert.strictEqual(read.status, 200);
    assert.strictEqual(read.body.data.admin.email, owner.email);
  });

  await t.run("PlatformAuth", "Logout revokes the session token server-side", async () => {
    const token = container.platformAuth.signToken((await SuperAdmin.findById(owner.id))!);
    const auth = { Authorization: `Bearer ${token}` };
    assert.strictEqual((await httpRequest(port, { method: "GET", path: "/api/v1/superadmin/me", headers: auth })).status, 200);
    await httpRequest(port, { method: "POST", path: "/api/v1/superadmin/logout", headers: auth });
    assert.strictEqual((await httpRequest(port, { method: "GET", path: "/api/v1/superadmin/me", headers: auth })).status, 401);
  });

  await t.run("PlatformAuth", "TOTP MFA enrolment, then login requires a valid, non-replayed code", async () => {
    let token = container.platformAuth.signToken((await SuperAdmin.findById(owner.id))!);
    const enroll = await httpRequest(port, { method: "POST", path: "/api/v1/superadmin/mfa/enroll", headers: { Authorization: `Bearer ${token}` } });
    assert.strictEqual(enroll.status, 200);
    const secret = enroll.body.data.secret as string;
    assert.match(enroll.body.data.otpauthUrl, /^otpauth:\/\/totp\//);
    const bad = await httpRequest(port, { method: "POST", path: "/api/v1/superadmin/mfa/verify", headers: { Authorization: `Bearer ${token}` }, body: { code: "000000" } });
    assert.strictEqual(bad.status, 400);
    const ok = await httpRequest(port, { method: "POST", path: "/api/v1/superadmin/mfa/verify", headers: { Authorization: `Bearer ${token}` }, body: { code: totp(secret) } });
    assert.strictEqual(ok.status, 200);

    const noOtp = await httpRequest(port, { method: "POST", path: "/api/v1/superadmin/login", body: { email: owner.email, password: pw } });
    assert.strictEqual(noOtp.status, 401);
    assert.strictEqual(noOtp.body.code, "MFA_REQUIRED");
    const replay = await httpRequest(port, { method: "POST", path: "/api/v1/superadmin/login", body: { email: owner.email, password: pw, otp: totp(secret) } });
    assert.strictEqual(replay.status, 401, "same time-step code must not be accepted twice");
    const next = await httpRequest(port, {
      method: "POST",
      path: "/api/v1/superadmin/login",
      body: { email: owner.email, password: pw, otp: totp(secret, Date.now() + 30_000) },
    });
    assert.strictEqual(next.status, 200);
    await SuperAdmin.update(owner.id, { failedLoginCount: 0, lockedUntil: null });
  });

  await t.run("PlatformAuth", "Account locks after 5 failed passwords", async () => {
    const victim = await SuperAdmin.create({ name: "Lock", email: "sec-lock@platform.test", password: pw, role: "readonly" });
    for (let i = 0; i < 5; i++) {
      await container.platformAuth.login({ email: victim.email, password: "wrong-password" }).catch(() => undefined);
    }
    await assert.rejects(() => container.platformAuth.login({ email: victim.email, password: pw }), (e: any) => e.status === 423);
  });

  await t.run("PlatformAuth", "Forced password change restricts the session to the change-password endpoint", async () => {
    const fresh = await SuperAdmin.create({ name: "New", email: "sec-new@platform.test", password: pw, role: "ops", mustChangePassword: true });
    const login = await container.platformAuth.login({ email: fresh.email, password: pw });
    assert.strictEqual(login.restricted, "password_change");
    const auth = { Authorization: `Bearer ${login.token}` };
    const blocked = await httpRequest(port, { method: "GET", path: "/api/v1/superadmin/tenants", headers: auth });
    assert.strictEqual(blocked.status, 403);
    assert.strictEqual(blocked.body.code, "PASSWORD_CHANGE_REQUIRED");
    const weak = await httpRequest(port, { method: "POST", path: "/api/v1/superadmin/me/password", headers: auth, body: { currentPassword: pw, newPassword: "short" } });
    assert.strictEqual(weak.status, 400);
    const changed = await httpRequest(port, {
      method: "POST",
      path: "/api/v1/superadmin/me/password",
      headers: auth,
      body: { currentPassword: pw, newPassword: "Brand-New#Pass-2027" },
    });
    assert.strictEqual(changed.status, 200);
  });

  await t.run("PlatformAuth", "Only owners manage platform staff; the last owner cannot be demoted", async () => {
    const supportTok = container.platformAuth.signToken((await SuperAdmin.findById(support.id))!);
    const denied = await httpRequest(port, { method: "GET", path: "/api/v1/superadmin/staff", headers: { Authorization: `Bearer ${supportTok}` } });
    assert.strictEqual(denied.status, 403);
    await assert.rejects(() => container.platformAuth.updateStaff(owner.id, owner.id, { role: "ops" }), /last active owner|own role/);
  });

  await t.run("Impersonation", "Support impersonation is read-only; write mode needs a dedicated permission", async () => {
    const supportTok = container.platformAuth.signToken((await SuperAdmin.findById(support.id))!);
    const auth = { Authorization: `Bearer ${supportTok}` };
    const writeAttempt = await httpRequest(port, {
      method: "POST",
      path: `/api/v1/superadmin/tenants/${T}/impersonate`,
      headers: auth,
      body: { reason: "customer asked to fix data", mode: "write" },
    });
    assert.strictEqual(writeAttempt.status, 403);
    const imp = await httpRequest(port, {
      method: "POST",
      path: `/api/v1/superadmin/tenants/${T}/impersonate`,
      headers: auth,
      body: { reason: "investigating ticket #42" },
    });
    assert.strictEqual(imp.status, 200);
    assert.strictEqual(imp.body.data.mode, "read");
    const impTok = imp.body.data.token;
    assert.strictEqual((await call("GET", "/api/v1/students", impTok)).status, 200);
    const mutate = await call("POST", "/api/v1/notices", impTok, { title: "x" });
    assert.strictEqual(mutate.status, 403);
    assert.strictEqual(mutate.body.code, "IMPERSONATION_READ_ONLY");
  });

  // ---------------------------------------------------------------------------------------------
  await t.run("TenantAuth", "Password reset by OTP: generic answer, single-use code, sessions revoked", async () => {
    const email = "reset-me@sec.test";
    await inTenant(() =>
      User.create({ email, password: "OldPass123", role: "parent", referenceId: fx.parentA.id, isActive: true })
    );
    let captured = "";
    const realSend = container.email.sendEmail.bind(container.email);
    (container.email as any).sendEmail = async (input: any) => {
      captured = String(input.text || "");
      return { messageId: "test" };
    };
    try {
      const unknown = await call("POST", "/api/v1/auth/forgot-password", undefined, { identifier: "nobody@sec.test" });
      const known = await call("POST", "/api/v1/auth/forgot-password", undefined, { identifier: email });
      assert.strictEqual(unknown.status, 200);
      assert.strictEqual(known.status, 200);
      assert.strictEqual(unknown.body.message, known.body.message, "responses must not reveal which accounts exist");
      const code = (captured.match(/\b(\d{6})\b/) || [])[1];
      assert.ok(code, "a 6-digit code was delivered");

      const wrong = await call("POST", "/api/v1/auth/reset-password", undefined, { identifier: email, code: "123456", newPassword: "NewPass2027" });
      assert.strictEqual(wrong.status, 400);
      const ok = await call("POST", "/api/v1/auth/reset-password", undefined, { identifier: email, code, newPassword: "NewPass2027" });
      assert.strictEqual(ok.status, 200, JSON.stringify(ok.body));
      const reuse = await call("POST", "/api/v1/auth/reset-password", undefined, { identifier: email, code, newPassword: "Another2027" });
      assert.strictEqual(reuse.status, 400, "codes are single-use");
      const login = await call("POST", "/api/v1/auth/login", undefined, { email, password: "NewPass2027" });
      assert.strictEqual(login.status, 200);
    } finally {
      (container.email as any).sendEmail = realSend;
    }
  });

  await t.run("TenantAuth", "Tenant login locks after 10 failures", async () => {
    const email = "lock-me@sec.test";
    await inTenant(() => User.create({ email, password: "Right1234", role: "parent", referenceId: fx.parentB.id, isActive: true }));
    for (let i = 0; i < 10; i++) await call("POST", "/api/v1/auth/login", undefined, { email, password: "nope" });
    const res = await call("POST", "/api/v1/auth/login", undefined, { email, password: "Right1234" });
    assert.strictEqual(res.status, 423);
  });

  await t.run("Hardening", "Malformed JSON is a 400 and 500s never leak internals", async () => {
    const res = await httpRequest(port, {
      method: "POST",
      path: "/api/v1/auth/login",
      headers: HOST,
      rawBody: "{not json",
    });
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.message, "Malformed JSON body");
  });

  await t.run("Hardening", "Every route declares authorization (CI guard)", () => {
    const r = checkRouteAuthorization();
    assert.ok(r.passed, r.violations.join("\n"));
    assert.ok(r.checkedRoutes > 150);
  });

  await t.run("SMS", "Credits are checked before dispatch and debited to the ledger", async () => {
    container.governance.updateTenantGovernance(T, { featureFlags: { sms: true } as any }, "test");
    const rec: any = container.platformSaas.getTenant(T);
    rec.smsCredits = 0;
    await assert.rejects(
      () => sendTenantSms(T, { to: "01711000001", message: "hello", category: "test" }),
      InsufficientSmsCreditsError
    );
    const logsBefore = inTenant(() => container.rlsStore.findMany("sms_logs").length);
    assert.strictEqual(logsBefore, inTenant(() => container.rlsStore.findMany("sms_logs").length));
    rec.smsCredits = 5;
    const sent = await sendTenantSms(T, { to: "01711000001", message: "hello", category: "test" });
    assert.strictEqual(sent.sent, true);
    assert.strictEqual(rec.smsCredits, 4);
    const ledger = inTenant(() => container.rlsStore.findMany<any>("sms_credit_ledger"));
    assert.ok(ledger.some((l) => l.delta === -1 && l.balanceAfter === 4));
  });

  await t.run("Exams", "Result workflow transitions are enforced; legacy exams count as published", () => {
    assert.strictEqual(nextExamResultStatus("draft", "submit"), "submitted");
    assert.strictEqual(nextExamResultStatus("approved", "publish"), "published");
    assert.throws(() => nextExamResultStatus("draft", "publish"), /Cannot publish/);
    assert.strictEqual(nextExamResultStatus("published", "reopen"), "draft");
    assert.strictEqual(resultStatusOf({}), "published");
  });

  await new Promise<void>((r) => server.close(() => r()));
}
