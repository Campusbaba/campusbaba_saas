import assert from "assert";
import http from "http";
import { TestSuite, httpRequest } from "./harness";
import app from "../src/app";
import { container } from "../src/composition/container";
import { RlsTenantStore } from "../src/infrastructure/persistence/postgres/rlsTransaction";
import { seedBangladeshArchetypeTenants } from "../src/seed/bdArchetypeSeeds";
import { agingBucket, applyWaiver, computeFine, periodKey, statusOf, totals } from "../src/domain/fees/FeeEngine";
import { findClashes, weekdayCountInMonth } from "../src/domain/scheduling/Clash";
import { computePayslip } from "../src/domain/hr/Payroll";
import { parseCsv, csvCell } from "../src/shared/csv";
import { sanitizeTemplateHtml } from "../src/shared/html";
import { SuperAdmin } from "../src/masterModels/SuperAdmin";
import { dhakaNow, defineTenantJobs } from "../src/jobs/tenantJobs";
import { registeredJobs } from "../src/jobs/scheduler";
import { BangladeshiPaymentGatewayAdapter } from "../src/infrastructure/payments/payment.adapters";

/** Phase C module suites: domain engines (pure) + HTTP flows for every new module. */
const T = "dhakamodel";
const HOST = { Host: `${T}.campusbaba.com` };

export function tenantToken(role: string, id: string, referenceId: string) {
  return container.invitationAuth.issueSessionTokens({ id, email: `${id}@mod.test`, role, referenceId, tenantId: T } as any).accessToken;
}
export const inTenant = <R>(fn: () => R): R => RlsTenantStore.runWithTenantContext({ tenantId: T }, fn);

export async function startServer() {
  await container.durability.start({ flushIntervalMs: 0 });
  if (!container.platformSaas.getTenant(T)) seedBangladeshArchetypeTenants(container);
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as any).port as number;
  const call = (method: string, path: string, token?: string, body?: unknown) =>
    httpRequest(port, { method, path, headers: { ...HOST, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body });
  return { server, call };
}

export async function runModuleTests(t: TestSuite) {
  // ------------------------------------------------------------------ domain engines (pure)
  await t.run("Domain", "FeeEngine: totals, waivers, status, fines, aging", async () => {
    const lines = [
      { feeHeadId: "a", name: "Tuition", amount: 1000, waived: 0 },
      { feeHeadId: "b", name: "Lab", amount: 500, waived: 0 },
    ];
    assert.deepStrictEqual(totals(lines, 0).net, 1500);
    const w = applyWaiver(lines, { kind: "percent", value: 10, feeHeadId: "a" });
    assert.strictEqual(totals(w, 0).net, 1400);
    assert.strictEqual(statusOf(w, 1400), "paid");
    assert.strictEqual(statusOf(w, 100), "partial");
    assert.throws(() => applyWaiver(lines, { kind: "percent", value: 150 }));
    assert.strictEqual(totals(applyWaiver(lines, { kind: "flat", value: 99999 }), 0).net, 0, "flat waiver never goes below zero");
    const due = new Date("2026-01-10T00:00:00Z");
    assert.strictEqual(computeFine({ kind: "per_day", amount: 10, graceDays: 5, maxAmount: 100 } as any, due, new Date("2026-01-20T00:00:00Z"), 1000), 50);
    assert.strictEqual(computeFine({ kind: "per_day", amount: 10, graceDays: 0, maxAmount: 100 } as any, due, new Date("2026-03-20T00:00:00Z"), 1000), 100);
    assert.strictEqual(agingBucket(due, new Date("2026-03-01T00:00:00Z")), "31-60");
    assert.strictEqual(periodKey("monthly", due), "2026-01");
  });

  await t.run("Domain", "Clash detection: teacher/room double-booking", async () => {
    const slots = [
      { id: "1", dayOfWeek: 1, startsAt: "09:00", endsAt: "10:00", teacherId: "t1", room: "R1", batchId: "b1" },
      { id: "2", dayOfWeek: 1, startsAt: "09:30", endsAt: "10:30", teacherId: "t1", room: "R2", batchId: "b2" },
      { id: "3", dayOfWeek: 1, startsAt: "10:00", endsAt: "11:00", teacherId: "t2", room: "r1", batchId: "b3" },
    ];
    const c = findClashes(slots[1], [slots[0], slots[2]]);
    assert.deepStrictEqual(c.map((x) => x.reason).sort(), ["teacher"], JSON.stringify(c));
    assert.strictEqual(findClashes(slots[2], [slots[0]]).length, 0, "touching slots do not clash");
    assert.throws(() => findClashes({ dayOfWeek: 1, startsAt: "10:00", endsAt: "09:00" }, []));
    assert.strictEqual(weekdayCountInMonth("2026-01", 4), 5); // Thursdays in January 2026
  });

  await t.run("Domain", "Payroll: unpaid leave and absences are deducted", async () => {
    const p = computePayslip({ basic: 20000, allowances: [{ name: "House", amount: 6000 }], deductions: [{ name: "PF", amount: 1000 }] } as any, { workingDays: 26, absentDays: 1, unpaidLeaveDays: 1 });
    assert.strictEqual(p.gross, 26000);
    assert.ok(p.net < 25000 && p.net > 22000, JSON.stringify(p));
  });

  await t.run("Domain", "Template sanitiser strips scripts, handlers and remote URLs", async () => {
    const out = sanitizeTemplateHtml('<p onclick="x()">Hi</p><script>alert(1)</script><img src="http://169.254.169.254/x"><img src="data:image/png;base64,AA"><a href="javascript:alert(1)">x</a><div style="background:url(http://evil)">y</div>');
    assert.ok(!/script|onclick|169\.254|javascript:|http:\/\/evil/i.test(out), out);
    assert.ok(out.includes("data:image/png"), "embedded images are kept");
    assert.strictEqual(dhakaNow(new Date("2026-01-01T20:30:00Z")).date, "2026-01-02");
  });

  await t.run("Domain", "CSV: RFC 4180 parsing and formula-injection-safe output", async () => {
    const { rows } = parseCsv('name,phone\n"Rahim, Jr",01711000000\n"He said ""hi""",x');
    assert.strictEqual(rows.length, 2);
    assert.strictEqual(rows[0].name, "Rahim, Jr");
    assert.strictEqual(rows[1].name, 'He said "hi"');
    assert.ok(!csvCell("=HYPERLINK(1)").startsWith("="));
  });

  // ------------------------------------------------------------------ HTTP flows
  const { server, call } = await startServer();
  const admin = tenantToken("admin", "mod-admin", "emp-mod-admin");
  const fx = inTenant(() => {
    const s = container.rlsStore;
    const c7 = s.insert<any>("class_sections", { name: "Class 7 - M", capacity: 3, currentEnrollment: 2 });
    const c8 = s.insert<any>("class_sections", { name: "Class 8 - M", capacity: 2, currentEnrollment: 1 });
    const g = s.insert<any>("guardians", { firstName: "Mod", lastName: "Parent", phone: "01711999001" });
    const k1 = s.insert<any>("students", { studentId: "STU-M1", firstName: "Mina", classRoomId: c7.id, parentId: g.id, status: "active" });
    const k2 = s.insert<any>("students", { studentId: "STU-M2", firstName: "Raju", classRoomId: c7.id, status: "active" });
    return { c7, c8, g, k1, k2 };
  });
  const parentTok = tenantToken("parent", "mod-parent", fx.g.id);
  const teacherTok = tenantToken("teacher", "mod-teacher", "no-such-teacher");

  try {
    await t.run("Academics", "Academic years: single current session, activate switches it", async () => {
      const y1 = await call("POST", "/api/v1/academics/academic-years", admin, { name: "2026", startDate: "2026-01-01", endDate: "2026-12-31", isCurrent: true });
      assert.strictEqual(y1.status, 201, JSON.stringify(y1.body));
      const y2 = await call("POST", "/api/v1/academics/academic-years", admin, { name: "2027", startDate: "2027-01-01", endDate: "2027-12-31" });
      assert.strictEqual(y2.status, 201, JSON.stringify(y2.body));
      const act = await call("POST", `/api/v1/academics/academic-years/${y2.body.data.id}/activate`, admin);
      assert.strictEqual(act.status, 200, JSON.stringify(act.body));
      const list = await call("GET", "/api/v1/academics/academic-years?limit=100", admin);
      const current = list.body.data.filter((y: any) => y.isCurrent);
      assert.strictEqual(current.length, 1);
      assert.strictEqual(current[0].name, "2027");
      (fx as any).y2027 = y2.body.data.id;
    });

    await t.run("Academics", "Subjects: unique code, pass mark ≤ full mark; teachers cannot write", async () => {
      const ok = await call("POST", "/api/v1/academics/subjects", admin, { name: "Mathematics", code: "math", fullMarks: 100, passMarks: 33 });
      assert.strictEqual(ok.status, 201, JSON.stringify(ok.body));
      assert.strictEqual(ok.body.data.code, "MATH");
      assert.strictEqual((await call("POST", "/api/v1/academics/subjects", admin, { name: "Maths 2", code: "MATH", fullMarks: 100, passMarks: 33 })).status, 409);
      assert.strictEqual((await call("POST", "/api/v1/academics/subjects", admin, { name: "Bad", code: "BAD", fullMarks: 50, passMarks: 60 })).status, 400);
      assert.strictEqual((await call("POST", "/api/v1/academics/subjects", teacherTok, { name: "X", code: "X", fullMarks: 100, passMarks: 33 })).status, 403);
    });

    await t.run("Academics", "Promotion: dry run, capacity check, enrollment history", async () => {
      const base = { fromClassRoomId: fx.c7.id, toClassRoomId: fx.c8.id, toAcademicYearId: (fx as any).y2027 };
      const tooMany = await call("POST", "/api/v1/academics/promotions", admin, base);
      assert.strictEqual(tooMany.status, 409, "2 students into 1 free seat must be refused");
      const dry = await call("POST", "/api/v1/academics/promotions", admin, { ...base, retainStudentIds: [fx.k2.id], dryRun: true });
      assert.strictEqual(dry.status, 200);
      assert.deepStrictEqual([dry.body.data.promoted, dry.body.data.retained], [1, 1]);
      const run = await call("POST", "/api/v1/academics/promotions", admin, { ...base, retainStudentIds: [fx.k2.id] });
      assert.strictEqual(run.status, 200, JSON.stringify(run.body));
      assert.strictEqual(inTenant(() => container.rlsStore.findById<any>("students", fx.k1.id))!.classRoomId, fx.c8.id);
      assert.strictEqual((await call("POST", "/api/v1/academics/promotions", admin, base)).status, 409, "no double enrollment in a session");
      const hist = await call("GET", `/api/v1/academics/students/${fx.k1.id}/history`, parentTok);
      assert.strictEqual(hist.status, 200);
      assert.strictEqual(hist.body.data[0].status, "promoted");
      assert.strictEqual((await call("GET", `/api/v1/academics/students/${fx.k2.id}/history`, parentTok)).status, 403);
    });

    await t.run("Fees", "Generate invoices idempotently, waive, collect partial + full, receipt PDF", async () => {
      const head = await call("POST", "/api/v1/fees/heads", admin, { name: "Tuition", code: "TUI-M" });
      assert.strictEqual(head.status, 201, JSON.stringify(head.body));
      const st = await call("POST", "/api/v1/fees/structures", admin, { name: "Class 8 monthly", classRoomId: fx.c8.id, items: [{ feeHeadId: head.body.data.id, amount: 2000 }], dueDay: 10 });
      assert.strictEqual(st.status, 201, JSON.stringify(st.body));
      assert.strictEqual((await call("POST", "/api/v1/fees/structures", admin, { name: "nobody", items: [{ feeHeadId: head.body.data.id, amount: 1 }] })).status, 400);

      const gen = await call("POST", "/api/v1/fees/invoices/generate", admin, { period: "2026-11" });
      assert.strictEqual(gen.status, 200, JSON.stringify(gen.body));
      assert.ok(gen.body.data.created >= 1);
      const again = await call("POST", "/api/v1/fees/invoices/generate", admin, { period: "2026-11" });
      assert.strictEqual(again.body.data.created, 0, "re-running must not duplicate invoices");

      const mine = await call("GET", `/api/v1/fees/invoices?studentId=${fx.k1.id}`, admin);
      const inv = mine.body.data.find((i: any) => i.period === "2026-11");
      assert.ok(inv, "invoice for promoted student exists");
      assert.strictEqual(inv.net, 2000);

      const waived = await call("POST", `/api/v1/fees/invoices/${inv.id}/waivers`, admin, { kind: "percent", value: 25, reason: "Sibling discount" });
      assert.strictEqual(waived.status, 200, JSON.stringify(waived.body));
      assert.strictEqual(waived.body.data.net, 1500);
      assert.strictEqual((await call("POST", `/api/v1/fees/invoices/${inv.id}/collect`, admin, { amount: 5000, method: "cash" })).status, 400, "overpayment refused");

      const p1 = await call("POST", `/api/v1/fees/invoices/${inv.id}/collect`, admin, { amount: 500, method: "bkash", reference: "TRX-MOD-1" });
      assert.strictEqual(p1.status, 201, JSON.stringify(p1.body));
      assert.strictEqual(p1.body.data.invoice.status, "partial");
      assert.match(p1.body.data.receipt.receiptNo, /^RCPT-\d{4}-/);
      assert.strictEqual((await call("POST", `/api/v1/fees/invoices/${inv.id}/collect`, admin, { amount: 100, method: "bkash", reference: "trx-mod-1" })).status, 409, "duplicate MFS reference refused");
      const p2 = await call("POST", `/api/v1/fees/invoices/${inv.id}/collect`, admin, { amount: 1000, method: "cash" });
      assert.strictEqual(p2.body.data.invoice.status, "paid");

      const pdf = await call("GET", `/api/v1/fees/receipts/${p2.body.data.receipt.id}/pdf`, parentTok);
      assert.strictEqual(pdf.status, 200);
      assert.match(String(pdf.headers["content-type"]), /application\/pdf/);

      assert.strictEqual((await call("POST", `/api/v1/fees/invoices/${inv.id}/void`, admin, { reason: "mistake" })).status, 409, "paid invoice cannot be voided");
      const vr = await call("POST", `/api/v1/fees/receipts/${p2.body.data.receipt.id}/void`, admin, { reason: "Counterfeit note" });
      assert.strictEqual(vr.status, 200);
      assert.strictEqual(vr.body.data.status, "partial");
      (fx as any).invoiceId = inv.id;
    });

    await t.run("Fees", "Scoping: guardians see only their children's invoices; dues/summary staff-only", async () => {
      const list = await call("GET", "/api/v1/fees/invoices", parentTok);
      assert.strictEqual(list.status, 200);
      assert.ok(list.body.data.length >= 1);
      assert.ok(list.body.data.every((i: any) => i.studentId === fx.k1.id));
      assert.strictEqual((await call("GET", "/api/v1/fees/dues", parentTok)).status, 403);
      assert.strictEqual((await call("POST", `/api/v1/fees/invoices/${(fx as any).invoiceId}/collect`, parentTok, { amount: 1, method: "cash" })).status, 403);
      const dues = await call("GET", "/api/v1/fees/dues", admin);
      assert.strictEqual(dues.status, 200);
      assert.ok(dues.body.totals.total >= 1000);
      const sum = await call("GET", "/api/v1/fees/summary", admin);
      assert.strictEqual(sum.status, 200);
      assert.ok(sum.body.data.outstanding >= 1000);
    });

    await t.run("Fees", "Online payment: checkout, forged callback ignored, verified callback posts one receipt", async () => {
      // Stand-in gateway with HMAC-signed callbacks (the default test config enables only `manual`).
      const gateways: Map<string, any> = (container.providerResolver as any).defaultPaymentGateways;
      const previous = gateways.get("bkash");
      const previousNagad = gateways.get("nagad");
      gateways.delete("nagad");
      const sim = new BangladeshiPaymentGatewayAdapter({ gatewayCode: "bkash", signingSecret: "module-test" });
      gateways.set("bkash", sim);
      const port = (server.address() as any).port as number;
      const pub = (method: string, path: string, body?: unknown, sig?: string) =>
        httpRequest(port, { method, path, headers: { ...HOST, ...(sig ? { "x-gateway-signature": sig } : {}) }, body });
      try {
        const invId = (fx as any).invoiceId;
        const before = (await call("GET", `/api/v1/fees/invoices/${invId}`, admin)).body.data;
        const start = await call("POST", `/api/v1/fees/invoices/${invId}/pay-online`, parentTok, { gateway: "bkash", amount: 300 });
        assert.strictEqual(start.status, 201, JSON.stringify(start.body));
        assert.ok(start.body.data.redirectUrl && start.body.data.ref);
        assert.strictEqual((await call("POST", `/api/v1/fees/invoices/${invId}/pay-online`, parentTok, { gateway: "bkash", amount: 999999 })).status, 400, "more than the balance is refused");
        assert.strictEqual((await call("POST", `/api/v1/fees/invoices/${invId}/pay-online`, parentTok, { gateway: "nagad" })).status, 400, "gateway that is not set up");
        const ref = start.body.data.ref;
        const cb = `/api/v1/public/payments/bkash/callback?tenant=${T}&ref=${ref}`;
        const paid = { transactionId: "BK-ONLINE-1", invoiceId: invId, amountBdt: 300, status: "paid" };

        const forged = await pub("POST", cb, paid);
        assert.strictEqual(forged.status, 303);
        assert.match(String(forged.headers.location), /payment-result\?status=failed/);
        assert.strictEqual(inTenant(() => container.rlsStore.findById<any>("online_payments", ref))!.status, "pending", "unsigned callback must not change the checkout");

        const ok = await pub("POST", cb, paid, sim.signWebhookPayload(paid));
        assert.strictEqual(ok.status, 303);
        assert.match(String(ok.headers.location), /status=paid/);
        const replay = await pub("POST", `/api/v1/public/payments/bkash/ipn?tenant=${T}&ref=${ref}`, paid, sim.signWebhookPayload(paid));
        assert.strictEqual(replay.body.status, "already_paid");
        const after = (await call("GET", `/api/v1/fees/invoices/${invId}`, admin)).body.data;
        assert.strictEqual(after.paid, before.paid + 300);
        assert.strictEqual(after.receipts.filter((r: any) => r.reference === "BK-ONLINE-1").length, 1, "exactly one receipt");

        // A verified payment that does not match the checkout goes to review, not to the ledger.
        const s2 = await call("POST", `/api/v1/fees/invoices/${invId}/pay-online`, parentTok, { gateway: "bkash", amount: 200 });
        const off = { transactionId: "BK-ONLINE-2", invoiceId: invId, amountBdt: 20, status: "paid" };
        const r2 = await pub("GET", `/api/v1/public/payments/bkash/callback?tenant=${T}&ref=${s2.body.data.ref}&${new URLSearchParams(off as any)}`, undefined, sim.signWebhookPayload(off));
        assert.match(String(r2.headers.location), /status=needs_review/);
        assert.strictEqual((await call("GET", `/api/v1/fees/invoices/${invId}`, admin)).body.data.paid, after.paid);

        const mine = await call("GET", "/api/v1/fees/online-payments", parentTok);
        assert.strictEqual(mine.status, 200);
        assert.ok(mine.body.data.some((p: any) => p.id === ref && p.status === "paid" && p.receiptNo));
        assert.ok(mine.body.data.every((p: any) => p.redirectUrl === undefined));
        assert.strictEqual((await pub("POST", `/api/v1/public/payments/bkash/ipn?tenant=nope&ref=${ref}`, paid)).status, 404);
      } finally {
        if (previous) gateways.set("bkash", previous);
        else gateways.delete("bkash");
        if (previousNagad) gateways.set("nagad", previousNagad);
      }
    });

    await t.run("Analytics", "Finance and overview analytics: consistent KPIs, aging, forecast; staff only", async () => {
      const fin = await call("GET", "/api/v1/analytics/finance?months=6", admin);
      assert.strictEqual(fin.status, 200, JSON.stringify(fin.body));
      const d = fin.body.data;
      assert.strictEqual(d.series.length, 6);
      const agingTotal = d.aging.reduce((s: number, a: any) => s + a.amount, 0);
      assert.ok(Math.abs(agingTotal - d.kpis.outstanding) < 0.01, "aging buckets add up to outstanding");
      assert.ok(d.kpis.outstanding >= 0 && d.kpis.collectionRate12m >= 0 && d.kpis.collectionRate12m <= 100);
      assert.ok(d.kpis.collected12m > 0, "receipts from the fee tests are counted");
      assert.ok(d.methodMix.some((m: any) => m.method === "bkash"));
      assert.ok(typeof d.forecast.expectedCollection === "number");
      assert.ok(Array.isArray(d.topDefaulters) && d.dailyCollections.length === 30);
      const ov = await call("GET", "/api/v1/analytics/overview", admin);
      assert.strictEqual(ov.status, 200, JSON.stringify(ov.body));
      assert.ok(ov.body.data.people.activeStudents >= 1);
      assert.ok(Array.isArray(ov.body.data.admissions.funnel));
      assert.ok(Array.isArray(ov.body.data.alerts));
      assert.strictEqual((await call("GET", "/api/v1/analytics/finance", parentTok)).status, 403);
      assert.strictEqual((await call("GET", "/api/v1/analytics/overview", teacherTok)).status, 403);
    });

    await t.run("Fees", "Late fines apply once (idempotent) and reminders support dry-run", async () => {
      assert.strictEqual((await call("POST", "/api/v1/fees/fine-rules", admin, { name: "Late", kind: "flat", amount: 100, graceDays: 0 })).status, 201);
      const a1 = await call("POST", "/api/v1/fees/fines/apply", admin, { asOf: "2027-01-31" });
      assert.strictEqual(a1.status, 200);
      assert.ok(a1.body.data.updated >= 1);
      const a2 = await call("POST", "/api/v1/fees/fines/apply", admin, { asOf: "2027-01-31" });
      assert.strictEqual(a2.body.data.updated, 0);
      const inv = await call("GET", `/api/v1/fees/invoices/${(fx as any).invoiceId}`, admin);
      assert.strictEqual(inv.body.data.lines.filter((l: any) => l.fine).length, 1);
      const rem = await call("POST", "/api/v1/fees/reminders", admin, { dryRun: true });
      assert.strictEqual(rem.status, 200);
      assert.strictEqual(rem.body.dryRun, true);
    });

    // ---------------------------------------------------------------- admissions
    const head = inTenant(() => container.rlsStore.insert<any>("fee_heads", { name: "Admission", code: "ADM-M" }));
    await t.run("Admissions", "Lead lifecycle: de-dup by phone, activity moves stage, convert creates student + guardian + invoice", async () => {
      const l = await call("POST", "/api/v1/admissions/leads", admin, { studentName: "Nabil", guardianName: "Rafiq", phone: "01811222333", source: "facebook" });
      assert.strictEqual(l.status, 201, JSON.stringify(l.body));
      assert.strictEqual(l.body.data.stage, "new");
      assert.strictEqual((await call("POST", "/api/v1/admissions/leads", admin, { studentName: "Dup", phone: "+8801811222333" })).status, 409, "same number, open lead");
      const act = await call("POST", `/api/v1/admissions/leads/${l.body.data.id}/activities`, admin, { type: "call", note: "Interested in Class 8", followUpAt: "2026-12-20" });
      assert.strictEqual(act.status, 201);
      const after = await call("GET", `/api/v1/admissions/leads/${l.body.data.id}`, admin);
      assert.strictEqual(after.body.data.stage, "contacted");
      assert.strictEqual((await call("POST", `/api/v1/admissions/leads/${l.body.data.id}/stage`, admin, { stage: "lost" })).status, 400, "lost needs a reason");
      const conv = await call("POST", `/api/v1/admissions/leads/${l.body.data.id}/convert`, admin, {
        firstName: "Nabil", classRoomId: fx.c8.id, guardian: { firstName: "Rafiq", phone: "01811222333", relation: "father" },
        admissionFee: { feeHeadId: head.id, amount: 3000, dueDate: "2026-12-31" },
      });
      assert.strictEqual(conv.status, 409, "Class 8 is full (2/2) after promotion");
      const room = inTenant(() => container.rlsStore.updateById<any>("class_sections", fx.c8.id, { capacity: 10 }));
      assert.ok(room);
      const ok = await call("POST", `/api/v1/admissions/leads/${l.body.data.id}/convert`, admin, {
        firstName: "Nabil", classRoomId: fx.c8.id, guardian: { firstName: "Rafiq", phone: "01811222333", relation: "father" },
        admissionFee: { feeHeadId: head.id, amount: 3000, dueDate: "2026-12-31" },
      });
      assert.strictEqual(ok.status, 201, JSON.stringify(ok.body));
      assert.match(ok.body.data.student.studentId, /^STU-/);
      assert.strictEqual(ok.body.data.invoice.net, 3000);
      assert.strictEqual((await call("POST", `/api/v1/admissions/leads/${l.body.data.id}/convert`, admin, { firstName: "X", classRoomId: fx.c8.id, guardian: { firstName: "R", phone: "01811222333" } })).status, 409, "cannot admit twice");
      const funnel = await call("GET", "/api/v1/admissions/funnel", admin);
      assert.ok(funnel.body.data.byStage.admitted >= 1);
      assert.strictEqual((await call("GET", "/api/v1/admissions/leads", parentTok)).status, 403);
    });

    await t.run("Admissions", "Public enquiry form: open for live tenant, creates application + website lead, 404 for unknown", async () => {
      const form = await call("GET", `/api/v1/public/admissions/${T}`);
      assert.strictEqual(form.status, 200);
      assert.ok(form.body.data.institution.name);
      assert.strictEqual(form.body.data.students, undefined, "no internal data in the public form");
      const sub = await call("POST", `/api/v1/public/admissions/${T}`, undefined, { studentName: "Web Kid", guardianName: "Web Parent", phone: "01911000777", message: "Seat for Class 6?" });
      assert.strictEqual(sub.status, 201, JSON.stringify(sub.body));
      const apps = await call("GET", "/api/v1/admissions/applications", admin);
      const app = apps.body.data.find((a: any) => a.studentName === "Web Kid");
      assert.ok(app && app.leadId);
      const lead = await call("GET", `/api/v1/admissions/leads/${app.leadId}`, admin);
      assert.strictEqual(lead.body.data.source, "website");
      assert.strictEqual((await call("POST", `/api/v1/public/admissions/${T}`, undefined, { studentName: "x", guardianName: "y", phone: "123" })).status, 400);
      assert.strictEqual((await call("GET", "/api/v1/public/admissions/no-such-school")).status, 404);
    });

    // ---------------------------------------------------------------- documents
    await t.run("Documents", "Issue certificate with serial, sanitised template, public verify, revoke", async () => {
      const tpl = await call("POST", "/api/v1/documents/templates", admin, { name: "Testimonial", kind: "testimonial", bodyHtml: '<h1>{{institution}}</h1><p>This is to certify that {{student.name}} ({{student.id}})</p><script>steal()</script><img src="https://evil.example/x.png">' });
      assert.strictEqual(tpl.status, 201, JSON.stringify(tpl.body));
      assert.ok(!/script|evil\.example/.test(tpl.body.data.bodyHtml));
      const iss = await call("POST", "/api/v1/documents/issue", admin, { templateId: tpl.body.data.id, studentIds: [fx.k1.id] });
      assert.strictEqual(iss.status, 201, JSON.stringify(iss.body));
      const doc = iss.body.data[0];
      assert.match(doc.serialNo, /^TST-\d{4}-\d+/);
      assert.strictEqual(doc.verifyTokenHash, undefined, "hash never leaves the server");
      const v = await call("GET", `/api/v1/public/verify/${encodeURIComponent(doc.verifyToken)}`);
      assert.strictEqual(v.status, 200);
      assert.strictEqual(v.body.valid, true);
      assert.strictEqual(v.body.data.serialNo, doc.serialNo);
      assert.strictEqual((await call("GET", `/api/v1/public/verify/${T}.forged-token`)).status, 404);
      const pdf = await call("GET", `/api/v1/documents/issued/${doc.id}/pdf`, admin);
      assert.strictEqual(pdf.status, 200);
      assert.strictEqual((await call("POST", `/api/v1/documents/issued/${doc.id}/revoke`, admin, { reason: "Issued in error" })).status, 200);
      const v2 = await call("GET", `/api/v1/public/verify/${encodeURIComponent(doc.verifyToken)}`);
      assert.strictEqual(v2.body.valid, false);
      assert.strictEqual(v2.body.data.status, "revoked");
      assert.strictEqual((await call("POST", "/api/v1/documents/issue", teacherTok, { templateId: tpl.body.data.id, studentIds: [fx.k1.id] })).status, 403);
    });

    // ---------------------------------------------------------------- imports
    await t.run("Imports", "CSV import validates every row, refuses commit with errors, commits once", async () => {
      const tplCsv = await call("GET", "/api/v1/imports/students/template", admin);
      assert.strictEqual(tplCsv.status, 200);
      const bad = "firstName,className,guardianName,guardianPhone\nAli,Class 8 - M,Abba,01711\nBadClass,Nope,,\n";
      const v1 = await call("POST", "/api/v1/imports/students/validate", admin, { csv: bad });
      assert.strictEqual(v1.status, 200, JSON.stringify(v1.body));
      assert.strictEqual(v1.body.data.status, "invalid");
      assert.ok(v1.body.data.errors.some((e: any) => e.field === "guardianPhone"), JSON.stringify(v1.body.data.errors));
      assert.ok(v1.body.data.errors.some((e: any) => e.field === "className" && e.row === 3));
      assert.strictEqual((await call("POST", "/api/v1/imports/students/commit", admin, { jobId: v1.body.data.jobId })).status, 409);
      const good = "firstName,lastName,className,rollNumber,guardianName,guardianPhone\nAli,Hasan,Class 8 - M,21,Abba,01712000001\nSumi,Akter,Class 8 - M,22,Amma,01712000002\n";
      const v2 = await call("POST", "/api/v1/imports/students/validate", admin, { csv: good, fileName: "batch.csv" });
      assert.strictEqual(v2.body.data.status, "validated", JSON.stringify(v2.body.data.errors));
      const c = await call("POST", "/api/v1/imports/students/commit", admin, { jobId: v2.body.data.jobId });
      assert.strictEqual(c.status, 200, JSON.stringify(c.body));
      assert.strictEqual(c.body.data.created, 2);
      assert.strictEqual((await call("POST", "/api/v1/imports/students/commit", admin, { jobId: v2.body.data.jobId })).status, 409, "commit once");
      const dupRoll = await call("POST", "/api/v1/imports/students/validate", admin, { csv: "firstName,className,rollNumber\nZed,Class 8 - M,21\n" });
      assert.ok(dupRoll.body.data.errors.some((e: any) => e.field === "rollNumber"));
    });

    // ---------------------------------------------------------------- coaching
    await container.governance.updateTenantGovernance(T, { featureFlags: { coachingBatches: true, transport: true, hostel: true, library: true, sms: true } as any }, "test");
    const teacher = inTenant(() => container.rlsStore.insert<any>("staff", { staffKind: "teacher", firstName: "Farid", phone: "01713000111", status: "active" }));
    const teacher2 = inTenant(() => container.rlsStore.insert<any>("staff", { staffKind: "teacher", firstName: "Jui", status: "active" }));
    const farid = tenantToken("teacher", "mod-farid", teacher.id);
    await t.run("Coaching", "Batches: unique code, waitlist when full, withdraw promotes waitlist, transfer", async () => {
      const b1 = await call("POST", "/api/v1/coaching/batches", admin, { name: "HSC Physics A", batchCode: "phy-a", capacity: 1, monthlyFee: 1500, teacherId: teacher.id });
      assert.strictEqual(b1.status, 201, JSON.stringify(b1.body));
      assert.strictEqual(b1.body.data.batchCode, "PHY-A");
      assert.strictEqual((await call("POST", "/api/v1/coaching/batches", admin, { name: "Dup", batchCode: "PHY-A", capacity: 5 })).status, 409);
      const b2 = await call("POST", "/api/v1/coaching/batches", admin, { name: "HSC Physics B", batchCode: "PHY-B", capacity: 5, teacherId: teacher2.id });
      const e1 = await call("POST", `/api/v1/coaching/batches/${b1.body.data.id}/enroll`, admin, { studentId: fx.k1.id });
      assert.strictEqual(e1.body.waitlisted, false);
      const e2 = await call("POST", `/api/v1/coaching/batches/${b1.body.data.id}/enroll`, admin, { studentId: fx.k2.id });
      assert.strictEqual(e2.body.waitlisted, true);
      assert.strictEqual((await call("POST", `/api/v1/coaching/batches/${b1.body.data.id}/enroll`, admin, { studentId: fx.k1.id })).status, 409);
      const tr = await call("POST", `/api/v1/coaching/batches/${b1.body.data.id}/transfer`, admin, { studentId: fx.k1.id, toBatchId: b2.body.data.id, reason: "Timing clash" });
      assert.strictEqual(tr.status, 200, JSON.stringify(tr.body));
      assert.strictEqual(tr.body.promotedFromWaitlist, fx.k2.id, "seat freed → first waitlisted student promoted");
      const list = await call("GET", `/api/v1/coaching/batches/${b1.body.data.id}/students`, farid);
      assert.strictEqual(list.status, 200, "assigned teacher can see the roster");
      assert.deepStrictEqual(list.body.data.map((r: any) => r.status), ["active"]);
      assert.strictEqual((await call("GET", `/api/v1/coaching/batches/${b2.body.data.id}/students`, farid)).status, 403, "not their batch");
      (fx as any).b1 = b1.body.data.id;
      (fx as any).b2 = b2.body.data.id;
    });

    await t.run("Coaching", "Schedules reject teacher/room clashes; remuneration → payables with maker-checker", async () => {
      const s1 = await call("POST", "/api/v1/coaching/schedules", admin, { batchId: (fx as any).b1, dayOfWeek: 0, startsAt: "16:00", endsAt: "17:30", room: "R-101" });
      assert.strictEqual(s1.status, 201, JSON.stringify(s1.body));
      assert.strictEqual(s1.body.data.teacherId, teacher.id, "defaults to the batch teacher");
      const clash = await call("POST", "/api/v1/coaching/schedules", admin, { batchId: (fx as any).b2, dayOfWeek: 0, startsAt: "17:00", endsAt: "18:00", room: "r-101" });
      assert.strictEqual(clash.status, 409);
      assert.match(clash.body.message, /room busy/);
      assert.strictEqual((await call("POST", "/api/v1/coaching/schedules", admin, { batchId: (fx as any).b2, dayOfWeek: 0, startsAt: "17:30", endsAt: "18:30", room: "R-101" })).status, 201, "back-to-back is fine");
      const tt = await call("GET", "/api/v1/coaching/timetable", farid);
      assert.strictEqual(tt.status, 200);
      const rule = await call("POST", "/api/v1/coaching/remuneration-rules", admin, { teacherId: teacher.id, batchId: (fx as any).b1, kind: "per_class", amount: 500 });
      assert.strictEqual(rule.status, 201, JSON.stringify(rule.body));
      const gen = await call("POST", "/api/v1/coaching/payables/generate", admin, { period: "2026-11" });
      assert.strictEqual(gen.status, 200);
      assert.strictEqual(gen.body.data.lines[0].units, 5, "5 Sundays in Nov 2026");
      assert.strictEqual(gen.body.data.total, 2500);
      const again = await call("POST", "/api/v1/coaching/payables/generate", admin, { period: "2026-11" });
      assert.strictEqual(again.body.data.created, 0);
      const pay = (await call("GET", "/api/v1/coaching/payables?period=2026-11", admin)).body.data[0];
      assert.strictEqual((await call("POST", `/api/v1/coaching/payables/${pay.id}/pay`, admin)).status, 409, "approve before pay");
      assert.strictEqual((await call("POST", `/api/v1/coaching/payables/${pay.id}/approve`, admin)).status, 200);
      assert.strictEqual((await call("POST", `/api/v1/coaching/payables/${pay.id}/pay`, admin, { method: "bkash", reference: "PAY-1" })).status, 200);
      assert.strictEqual((await call("GET", "/api/v1/coaching/payables", farid)).status, 403);
    });

    // ---------------------------------------------------------------- HR
    const hr = tenantToken("hr_manager", "mod-hr", "emp-mod-hr");
    await t.run("HR", "Leave: balance enforced, no overlap, no self-approval; payroll deducts absences and unpaid leave", async () => {
      const casual = await call("POST", "/api/v1/hr/leave-types", hr, { name: "Casual", code: "CL", daysPerYear: 2, paid: true });
      assert.strictEqual(casual.status, 201, JSON.stringify(casual.body));
      const unpaid = await call("POST", "/api/v1/hr/leave-types", hr, { name: "Unpaid", code: "LWP", daysPerYear: 0, paid: false });
      const tooMany = await call("POST", "/api/v1/hr/leave-requests", farid, { leaveTypeId: casual.body.data.id, from: "2026-11-02", to: "2026-11-04", reason: "Family" });
      assert.strictEqual(tooMany.status, 409, "3 days > 2 day balance");
      const lr = await call("POST", "/api/v1/hr/leave-requests", farid, { leaveTypeId: unpaid.body.data.id, from: "2026-11-02", to: "2026-11-03", reason: "Personal" });
      assert.strictEqual(lr.status, 201, JSON.stringify(lr.body));
      assert.strictEqual((await call("POST", "/api/v1/hr/leave-requests", farid, { leaveTypeId: unpaid.body.data.id, from: "2026-11-03", to: "2026-11-03", reason: "Again" })).status, 409, "overlap");
      assert.strictEqual((await call("POST", `/api/v1/hr/leave-requests/${lr.body.data.id}/decide`, farid, { decision: "approved" })).status, 403, "teachers cannot approve");
      assert.strictEqual((await call("POST", `/api/v1/hr/leave-requests/${lr.body.data.id}/decide`, hr, { decision: "approved" })).status, 200);
      const mine = await call("GET", "/api/v1/hr/leave-requests", farid);
      assert.ok(mine.body.data.every((r: any) => r.staffId === teacher.id));

      assert.strictEqual((await call("POST", "/api/v1/hr/staff-attendance/bulk", hr, { date: "2026-11-05", records: [{ staffId: teacher.id, status: "absent" }] })).status, 200);
      const ss = await call("POST", "/api/v1/hr/salary-structures", hr, { staffId: teacher.id, basic: 26000, allowances: [{ name: "House", amount: 50, kind: "percent_of_basic" }], deductions: [{ name: "PF", amount: 1000 }], effectiveFrom: "2026-01-01" });
      assert.strictEqual(ss.status, 201, JSON.stringify(ss.body));
      const dry = await call("POST", "/api/v1/hr/payroll/run", hr, { period: "2026-11", workingDays: 26, dryRun: true });
      assert.strictEqual(dry.status, 200, JSON.stringify(dry.body));
      const slip = dry.body.data.payslips.find((p: any) => p.staffId === teacher.id);
      assert.strictEqual(slip.gross, 39000);
      assert.deepStrictEqual([slip.attendance.absentDays, slip.attendance.unpaidLeaveDays], [1, 2]);
      assert.strictEqual(slip.net, 39000 - 1000 - 4500, "3 loss-of-pay days at 1500/day");
      const run = await call("POST", "/api/v1/hr/payroll/run", hr, { period: "2026-11", workingDays: 26 });
      assert.strictEqual(run.status, 201);
      assert.strictEqual((await call("POST", "/api/v1/hr/payroll/run", hr, { period: "2026-11" })).status, 409, "one run per period");
      assert.strictEqual((await call("POST", `/api/v1/hr/payroll/runs/${run.body.data.run.id}/approve`, hr)).status, 403, "maker-checker");
      assert.strictEqual((await call("POST", `/api/v1/hr/payroll/runs/${run.body.data.run.id}/approve`, admin)).status, 200);
      assert.strictEqual((await call("GET", "/api/v1/hr/me/payslips", farid)).body.data.length, 1, "approved slip visible to the teacher");
      const paid = await call("POST", `/api/v1/hr/payroll/runs/${run.body.data.run.id}/pay`, hr, { method: "bank-transfer" });
      assert.strictEqual(paid.status, 200);
      assert.ok(paid.body.data.expenseId, "salary expense posted");
      const mySlip = (await call("GET", "/api/v1/hr/me/payslips", farid)).body.data[0];
      assert.strictEqual((await call("GET", `/api/v1/hr/me/payslips/${mySlip.id}/pdf`, farid)).status, 200);
      assert.strictEqual((await call("GET", `/api/v1/hr/me/payslips/${mySlip.id}/pdf`, tenantToken("teacher", "mod-jui", teacher2.id))).status, 404, "not someone else's slip");
    });

    // ---------------------------------------------------------------- comms
    await t.run("Comms", "Audience preview shows credits; send refused without credits; scheduled message lifecycle", async () => {
      const tpl = await call("POST", "/api/v1/comms/templates", admin, { name: "Dues", body: "Dear {{guardian}}, ৳{{amount}} is due for {{student}}. - {{institution}}", category: "fees" });
      assert.strictEqual(tpl.status, 201);
      assert.strictEqual(tpl.body.data.encoding, "UCS_2");
      const pre = await call("POST", "/api/v1/comms/send", admin, { audience: { type: "students_with_dues" }, templateId: tpl.body.data.id });
      assert.strictEqual(pre.status, 200, JSON.stringify(pre.body));
      assert.strictEqual(pre.body.dryRun, true);
      assert.ok(pre.body.data.recipients >= 1);
      assert.match(pre.body.data.sample, /Mod Parent|Guardian/);
      const tenantRec: any = container.platformSaas.getTenant(T);
      tenantRec.smsCredits = 0;
      assert.strictEqual((await call("POST", "/api/v1/comms/send", admin, { audience: { type: "students_with_dues" }, templateId: tpl.body.data.id, dryRun: false })).status, 409);
      const sched = await call("POST", "/api/v1/comms/scheduled", admin, { audience: { type: "class", classRoomId: fx.c8.id }, message: "Parents meeting on Sunday", sendAt: new Date(Date.now() + 3600_000).toISOString() });
      assert.strictEqual(sched.status, 201, JSON.stringify(sched.body));
      assert.strictEqual((await call("POST", `/api/v1/comms/scheduled/${sched.body.data.id}/cancel`, admin)).status, 200);
      assert.strictEqual((await call("POST", `/api/v1/comms/scheduled/${sched.body.data.id}/cancel`, admin)).status, 409);
      assert.strictEqual((await call("POST", "/api/v1/comms/send", farid, { audience: { type: "all_guardians" }, message: "x" })).status, 403);
    });

    // ---------------------------------------------------------------- operations
    await t.run("Operations", "Transport capacity, hostel gender/bed rules, library loan limits and fines", async () => {
      const r = await call("POST", "/api/v1/operations/transport/routes", admin, { route_code: "R1", name: "Mirpur", monthly_fee: 1200 });
      assert.strictEqual(r.status, 201, JSON.stringify(r.body));
      const v = await call("POST", "/api/v1/operations/transport/vehicles", admin, { registration_no: "DHAKA-METRO-GA-1", capacity: 1, route_id: r.body.data.id });
      assert.strictEqual(v.status, 201);
      assert.strictEqual((await call("POST", "/api/v1/operations/transport/assignments", admin, { student_id: fx.k1.id, route_id: r.body.data.id, vehicle_id: v.body.data.id })).status, 201);
      assert.strictEqual((await call("POST", "/api/v1/operations/transport/assignments", admin, { student_id: fx.k2.id, route_id: r.body.data.id, vehicle_id: v.body.data.id })).status, 409, "vehicle full");
      const mine = await call("GET", "/api/v1/operations/transport/assignments", parentTok);
      assert.ok(mine.body.data.every((a: any) => a.student_id === fx.k1.id));

      inTenant(() => container.rlsStore.updateById("students", fx.k1.id, { gender: "female" }));
      const room = await call("POST", "/api/v1/operations/hostel/rooms", admin, { building_name: "Boys Block", room_number: "101", gender_policy: "male", bed_capacity: 2, monthly_seat_rent: 3000 });
      assert.strictEqual(room.status, 201);
      assert.strictEqual((await call("POST", "/api/v1/operations/hostel/allocations", admin, { student_id: fx.k1.id, room_id: room.body.data.id, bed_number: "A" })).status, 409, "gender policy");
      const al = await call("POST", "/api/v1/operations/hostel/allocations", admin, { student_id: fx.k2.id, room_id: room.body.data.id, bed_number: "A" });
      assert.strictEqual(al.status, 201, JSON.stringify(al.body));
      assert.strictEqual((await call("DELETE", `/api/v1/operations/hostel/rooms/${room.body.data.id}`, admin)).status, 409, "occupied room");
      assert.strictEqual((await call("POST", `/api/v1/operations/hostel/allocations/${al.body.data.id}/vacate`, admin)).status, 200);

      const book = await call("POST", "/api/v1/operations/library/books", admin, { barcode: "BK-1", title: "Physics 1st Paper", total_copies: 1 });
      assert.strictEqual(book.status, 201);
      const loan = await call("POST", "/api/v1/operations/library/loans", admin, { book_id: book.body.data.id, borrower_student_id: fx.k1.id, due_date: "2026-01-01" });
      assert.strictEqual(loan.status, 201, JSON.stringify(loan.body));
      assert.strictEqual((await call("POST", "/api/v1/operations/library/loans", admin, { book_id: book.body.data.id, borrower_student_id: fx.k2.id, due_date: "2026-12-30" })).status, 409, "no copies");
      assert.strictEqual((await call("PUT", `/api/v1/operations/library/books/${book.body.data.id}`, admin, { total_copies: 0 })).status, 409, "copies on loan");
      const ret = await call("POST", `/api/v1/operations/library/loans/${loan.body.data.id}/return`, admin, {});
      assert.ok(ret.body.data.fine_amount > 0, "overdue fine charged");
    });

    // ---------------------------------------------------------------- organization + platform ops
    await t.run("Organization", "Branches, setup checklist and support ticket round-trip with the platform", async () => {
      assert.strictEqual((await call("POST", "/api/v1/org/branches", admin, { name: "Main campus", code: "MAIN", isMain: true })).status, 201);
      const b2 = await call("POST", "/api/v1/org/branches", admin, { name: "Uttara", code: "UTR", isMain: true });
      const list = await call("GET", "/api/v1/org/branches", admin);
      assert.strictEqual(list.body.data.filter((b: any) => b.isMain).length, 1, "single main branch");
      assert.strictEqual((await call("DELETE", `/api/v1/org/branches/${b2.body.data.id}`, admin)).status, 409, "main branch protected");
      const cl = await call("GET", "/api/v1/org/setup-checklist", admin);
      assert.strictEqual(cl.status, 200);
      assert.ok(cl.body.data.percent > 0 && cl.body.data.steps.length >= 8);

      const tk = await call("POST", "/api/v1/org/support/tickets", admin, { subject: "Receipt printer", category: "technical", message: "Thermal receipt is cut off" });
      assert.strictEqual(tk.status, 201);
      const email = "support1@platform.test";
      const sa = (await SuperAdmin.findOne({ email })) || (await SuperAdmin.create({ name: "support 1", email, password: "Platform#Test-Pass-1", role: "support" }));
      const supportTok = container.platformAuth.signToken(sa as any);
      const inbox = await call("GET", "/api/v1/superadmin/support/tickets", supportTok);
      assert.strictEqual(inbox.status, 200, JSON.stringify(inbox.body));
      assert.ok(inbox.body.data.some((x: any) => x.id === tk.body.data.id && x.tenant === T));
      assert.strictEqual((await call("POST", `/api/v1/superadmin/support/tickets/${T}/${tk.body.data.id}/reply`, supportTok, { message: "Internal: check printer width", internal: true })).status, 200);
      assert.strictEqual((await call("POST", `/api/v1/superadmin/support/tickets/${T}/${tk.body.data.id}/reply`, supportTok, { message: "Set paper to 80mm" })).status, 200);
      const view = await call("GET", `/api/v1/org/support/tickets/${tk.body.data.id}`, admin);
      assert.strictEqual(view.body.data.messages.length, 2, "internal notes hidden from the tenant");
      assert.strictEqual(view.body.data.status, "pending_customer");
      assert.strictEqual((await call("POST", `/api/v1/superadmin/tenants/${T}/sms-credits`, supportTok, { delta: 100, reason: "Goodwill" })).status, 403, "support cannot grant credits");
      assert.strictEqual((await call("GET", "/api/v1/superadmin/revenue", supportTok)).status, 200);
    });

    await t.run("Platform", "Revenue ledger, tenant health and dunning queue; SMS credits need finance/owner", async () => {
      const email = "owner9@platform.test";
      const sa = (await SuperAdmin.findOne({ email })) || (await SuperAdmin.create({ name: "owner 9", email, password: "Platform#Test-Pass-1", role: "owner" }));
      const ownerTok = container.platformAuth.signToken(sa as any);
      const rev = await call("GET", "/api/v1/superadmin/revenue", ownerTok);
      assert.strictEqual(rev.status, 200);
      assert.ok(typeof rev.body.data.mrr === "number" && rev.body.data.tenants.total >= 1);
      const health = await call("GET", "/api/v1/superadmin/health", ownerTok);
      assert.strictEqual(health.status, 200);
      const me = health.body.data.find((x: any) => x.tenant === T);
      assert.ok(me && me.score >= 0 && me.score <= 100 && Array.isArray(me.reasons));
      assert.strictEqual((await call("GET", "/api/v1/superadmin/dunning", ownerTok)).status, 200);
      const before = Number((container.platformSaas.getTenant(T) as any).smsCredits || 0);
      const cr = await call("POST", `/api/v1/superadmin/tenants/${T}/sms-credits`, ownerTok, { delta: 500, reason: "Top-up purchase #42" });
      assert.strictEqual(cr.status, 200, JSON.stringify(cr.body));
      assert.strictEqual(cr.body.data.balance, before + 500);
      const credits = await call("GET", "/api/v1/comms/credits", admin);
      assert.strictEqual(credits.body.data.balance, before + 500);
      assert.ok(credits.body.data.ledger.some((l: any) => l.delta === 500));
      const onb = await call("GET", `/api/v1/superadmin/tenants/${T}/onboarding`, ownerTok);
      assert.strictEqual(onb.status, 200);
      assert.ok(onb.body.data.steps.find((s: any) => s.key === "sms").done, "credits tick the SMS step");
    });

    await t.run("Jobs", "Scheduler jobs run per tenant: due scheduled SMS is sent once; invoice job is idempotent", async () => {
      defineTenantJobs(true);
      const jobs = new Map(registeredJobs().map((j) => [j.name, j]));
      assert.ok(["scheduled-messages", "monthly-invoices", "daily-fines", "absent-sms", "dunning"].every((n) => jobs.has(n)));
      const msg = inTenant(() => container.rlsStore.insert<any>("scheduled_messages", { audience: { type: "custom", phones: ["01711000999"] }, message: "Exam routine published", sendAt: new Date(Date.now() - 1000), status: "scheduled" }));
      await jobs.get("scheduled-messages")!.run(container);
      const after = inTenant(() => container.rlsStore.findById<any>("scheduled_messages", msg.id));
      assert.strictEqual(after.status, "sent", JSON.stringify(after));
      assert.strictEqual(after.result.sent, 1);
      await jobs.get("scheduled-messages")!.run(container);
      assert.strictEqual(inTenant(() => container.rlsStore.findById<any>("scheduled_messages", msg.id)).result.sent, 1, "not re-sent");
      const count = () => inTenant(() => container.rlsStore.findMany("fee_invoices").length);
      await jobs.get("monthly-invoices")!.run(container);
      const n1 = count();
      await jobs.get("monthly-invoices")!.run(container);
      assert.strictEqual(count(), n1, "second tick creates nothing");
    });
  } finally {
    server.close();
  }
}
