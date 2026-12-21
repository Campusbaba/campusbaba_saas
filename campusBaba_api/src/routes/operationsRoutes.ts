import { Router } from "express";
import { z } from "zod";
import { authorize, requireFeatureFlag } from "../middlewares/authMiddleware";
import { PERMISSIONS as P } from "../domain/rbac/Permissions";
import { AppError } from "../middlewares/errorHandler";
import { crud, db, h, parse, audit, isoDate, money, id, paginate } from "../http/moduleKit";
import { resolveScope } from "../middlewares/accessScope";
import { round2 } from "../domain/fees/FeeEngine";
import { studentName } from "../application/modules/notifications";

/**
 * Operations: transport (routes, stops, vehicles, rider assignments), hostel (rooms, bed
 * allocations, meal plans) and library (catalogue, issue/return with overdue fines).
 * Field names follow the existing snake_case rows written by the /bd endpoints so both APIs share data.
 */
const router = Router();
const transport = Router();
const hostel = Router();
const library = Router();
transport.use(requireFeatureFlag("transport"));
hostel.use(requireFeatureFlag("hostel"));
library.use(requireFeatureFlag("library"));
router.use("/transport", transport);
router.use("/hostel", hostel);
router.use("/library", library);

const activeStudent = (sid: string) => {
  const s = db.must<any>("students", sid, "Student");
  if ((s.status || "active") !== "active") throw new AppError(409, "Student is not active");
  return s;
};

// ------------------------------------------------------------------ Transport
crud(transport, "/routes", {
  table: "transport_routes",
  entity: "TransportRoute",
  read: P.TRANSPORT_READ,
  write: P.TRANSPORT_WRITE,
  search: ["name", "route_code"],
  schema: z.object({
    route_code: z.string().min(1).max(20),
    name: z.string().min(1).max(120),
    name_bn: z.string().max(120).optional(),
    monthly_fee: money,
    status: z.enum(["active", "inactive"]).default("active"),
  }),
  prepare: (d, _req, existing) => {
    if (d.route_code && db.all<any>("transport_routes", (r) => String(r.route_code).toUpperCase() === d.route_code!.toUpperCase() && r.id !== existing?.id).length) {
      throw new AppError(409, `Route code '${d.route_code}' already exists`);
    }
    return d;
  },
  beforeDelete: (row) => {
    if (db.all<any>("transport_assignments", (a) => a.route_id === row.id && a.status === "active").length) throw new AppError(409, "Route has active riders");
  },
});

crud(transport, "/stops", {
  table: "transport_stops",
  entity: "TransportStop",
  read: P.TRANSPORT_READ,
  write: P.TRANSPORT_WRITE,
  filters: ["route_id"],
  sort: (a, b) => Number(a.sequence || 0) - Number(b.sequence || 0),
  schema: z.object({
    route_id: id,
    name: z.string().min(1).max(120),
    sequence: z.coerce.number().int().min(0).max(200),
    pickup_time: z.string().max(5).optional(),
    drop_time: z.string().max(5).optional(),
    fee: money.optional(),
  }),
  prepare: (d) => {
    if (d.route_id) db.must("transport_routes", d.route_id, "Route");
    return d;
  },
});

crud(transport, "/vehicles", {
  table: "transport_vehicles",
  entity: "TransportVehicle",
  read: P.TRANSPORT_READ,
  write: P.TRANSPORT_WRITE,
  filters: ["route_id"],
  schema: z.object({
    registration_no: z.string().min(1).max(30),
    capacity: z.coerce.number().int().min(1).max(200),
    route_id: id.optional(),
    driver_name: z.string().max(100).optional(),
    driver_phone: z.string().max(20).optional(),
    helper_name: z.string().max(100).optional(),
    fitness_expiry: isoDate.optional(),
    tax_token_expiry: isoDate.optional(),
    status: z.enum(["active", "maintenance", "retired"]).default("active"),
  }),
  prepare: (d) => {
    if (d.route_id) db.must("transport_routes", d.route_id, "Route");
    return d;
  },
});

transport.get("/assignments", authorize(P.TRANSPORT_READ), h((req, res) => {
  const scope = resolveScope(req);
  let rows = db.all<any>("transport_assignments", (a) => a.status === "active");
  if (!scope.all) rows = rows.filter((a) => scope.studentIds.has(String(a.student_id)));
  if (req.query.route_id) rows = rows.filter((a) => a.route_id === req.query.route_id);
  res.json({
    success: true,
    data: rows.map((a) => ({
      ...a,
      studentName: studentName(db.get<any>("students", a.student_id)),
      route: db.get<any>("transport_routes", a.route_id)?.name || null,
      stop: a.stop_id ? db.get<any>("transport_stops", a.stop_id)?.name || null : null,
    })),
  });
}));

transport.post("/assignments", authorize(P.TRANSPORT_WRITE), h(async (req, res) => {
  const body = parse(z.object({ student_id: id, route_id: id, stop_id: id.optional(), vehicle_id: id.optional(), start_date: isoDate.optional() }), req.body);
  activeStudent(body.student_id);
  const route = db.must<any>("transport_routes", body.route_id, "Route");
  if (body.stop_id) {
    const stop = db.must<any>("transport_stops", body.stop_id, "Stop");
    if (stop.route_id !== route.id) throw new AppError(400, "Stop is not on this route");
  }
  if (body.vehicle_id) {
    const v = db.must<any>("transport_vehicles", body.vehicle_id, "Vehicle");
    const riders = db.all<any>("transport_assignments", (a) => a.vehicle_id === v.id && a.status === "active").length;
    if (riders >= Number(v.capacity)) throw new AppError(409, `Vehicle ${v.registration_no} is full (${riders}/${v.capacity})`);
  }
  if (db.all<any>("transport_assignments", (a) => a.student_id === body.student_id && a.status === "active").length) throw new AppError(409, "Student already has an active transport assignment; end it first");
  const stopFee = body.stop_id ? db.get<any>("transport_stops", body.stop_id)?.fee : undefined;
  const row = db.insert("transport_assignments", { ...body, monthly_fee: stopFee ?? route.monthly_fee ?? 0, status: "active", start_date: body.start_date || new Date().toISOString().slice(0, 10) });
  await audit(req, "transport.assigned", "TransportAssignment", row.id, { student_id: body.student_id, route_id: body.route_id });
  res.status(201).json({ success: true, data: row });
}));

transport.post("/assignments/:id/end", authorize(P.TRANSPORT_WRITE), h(async (req, res) => {
  const a = db.must<any>("transport_assignments", req.params.id, "Assignment");
  if (a.status !== "active") throw new AppError(409, "Assignment already ended");
  const row = db.update("transport_assignments", a.id, { status: "ended", end_date: new Date().toISOString().slice(0, 10) });
  await audit(req, "transport.ended", "TransportAssignment", a.id);
  res.json({ success: true, data: row });
}));

// ------------------------------------------------------------------ Hostel
crud(hostel, "/rooms", {
  table: "hostel_rooms",
  entity: "HostelRoom",
  read: P.HOSTEL_READ,
  write: P.HOSTEL_WRITE,
  filters: ["building_name", "gender_policy"],
  schema: z.object({
    building_name: z.string().min(1).max(80),
    room_number: z.string().min(1).max(20),
    gender_policy: z.enum(["male", "female"]),
    bed_capacity: z.coerce.number().int().min(1).max(50),
    monthly_seat_rent: money,
  }),
  prepare: (d, _req, existing) => {
    const m = { ...existing, ...d };
    if (db.all<any>("hostel_rooms", (r) => r.building_name === m.building_name && r.room_number === m.room_number && r.id !== existing?.id).length) throw new AppError(409, "Room already exists in this building");
    if (existing && d.bed_capacity !== undefined && d.bed_capacity < Number(existing.occupied_beds || 0)) throw new AppError(409, "Capacity cannot be below current occupancy");
    return existing ? d : { ...d, occupied_beds: 0 };
  },
  beforeDelete: (row) => {
    if (Number(row.occupied_beds || 0) > 0) throw new AppError(409, "Room has residents");
  },
});

hostel.get("/allocations", authorize(P.HOSTEL_READ), h((req, res) => {
  const scope = resolveScope(req);
  let rows = db.all<any>("hostel_allocations", (a) => a.status === "active");
  if (!scope.all) rows = rows.filter((a) => scope.studentIds.has(String(a.student_id)));
  res.json({ success: true, data: rows.map((a) => ({ ...a, studentName: studentName(db.get<any>("students", a.student_id)), room: db.get<any>("hostel_rooms", a.room_id) })) });
}));

hostel.post("/allocations", authorize(P.HOSTEL_WRITE), h(async (req, res) => {
  const body = parse(z.object({ student_id: id, room_id: id, bed_number: z.string().min(1).max(10) }), req.body);
  const s = activeStudent(body.student_id);
  const room = db.must<any>("hostel_rooms", body.room_id, "Room");
  if (s.gender && room.gender_policy && s.gender !== room.gender_policy) throw new AppError(409, `Room is for ${room.gender_policy} residents`);
  if (Number(room.occupied_beds || 0) >= Number(room.bed_capacity)) throw new AppError(409, "Room is full");
  if (db.all<any>("hostel_allocations", (a) => a.room_id === room.id && a.bed_number === body.bed_number && a.status === "active").length) throw new AppError(409, `Bed ${body.bed_number} is taken`);
  if (db.all<any>("hostel_allocations", (a) => a.student_id === body.student_id && a.status === "active").length) throw new AppError(409, "Student already has a bed; vacate it first");
  db.update("hostel_rooms", room.id, { occupied_beds: Number(room.occupied_beds || 0) + 1 });
  const row = db.insert("hostel_allocations", { ...body, allocated_date: new Date().toISOString().slice(0, 10), status: "active" });
  await audit(req, "hostel.allocated", "HostelAllocation", row.id, body);
  res.status(201).json({ success: true, data: row });
}));

hostel.post("/allocations/:id/vacate", authorize(P.HOSTEL_WRITE), h(async (req, res) => {
  const a = db.must<any>("hostel_allocations", req.params.id, "Allocation");
  if (a.status !== "active") throw new AppError(409, "Already vacated");
  const room = db.get<any>("hostel_rooms", a.room_id);
  if (room) db.update("hostel_rooms", room.id, { occupied_beds: Math.max(0, Number(room.occupied_beds || 0) - 1) });
  const row = db.update("hostel_allocations", a.id, { status: "vacated", vacated_date: new Date().toISOString().slice(0, 10) });
  await audit(req, "hostel.vacated", "HostelAllocation", a.id);
  res.json({ success: true, data: row });
}));

crud(hostel, "/meal-plans", {
  table: "hostel_meals",
  entity: "HostelMealPlan",
  read: P.HOSTEL_READ,
  write: P.HOSTEL_WRITE,
  schema: z.object({
    name: z.string().min(1).max(80),
    day_of_week: z.coerce.number().int().min(0).max(6).optional(),
    breakfast: z.string().max(200).optional(),
    lunch: z.string().max(200).optional(),
    dinner: z.string().max(200).optional(),
    monthly_charge: money.optional(),
  }),
});

// ------------------------------------------------------------------ Library
crud(library, "/books", {
  table: "library_books",
  entity: "LibraryBook",
  read: P.LIBRARY_READ,
  write: P.LIBRARY_WRITE,
  filters: ["category"],
  search: ["title", "author", "barcode", "isbn"],
  schema: z.object({
    barcode: z.string().min(1).max(40),
    isbn: z.string().max(20).optional(),
    title: z.string().min(1).max(250),
    title_bn: z.string().max(250).optional(),
    author: z.string().max(150).default(""),
    category: z.string().max(60).default("general"),
    total_copies: z.coerce.number().int().min(0).max(10000),
    shelf: z.string().max(30).optional(),
  }),
  prepare: (d, _req, existing) => {
    if (d.barcode && db.all<any>("library_books", (b) => b.barcode === d.barcode && b.id !== existing?.id).length) throw new AppError(409, `Barcode '${d.barcode}' already exists`);
    if (d.total_copies === undefined) return d;
    const onLoan = existing ? Number(existing.total_copies || 0) - Number(existing.available_copies || 0) : 0;
    if (d.total_copies < onLoan) throw new AppError(409, `${onLoan} copies are on loan; total cannot be lower`);
    return { ...d, available_copies: d.total_copies - onLoan };
  },
  beforeDelete: (row) => {
    if (Number(row.available_copies || 0) < Number(row.total_copies || 0)) throw new AppError(409, "Copies are on loan");
  },
});

const FINE_PER_DAY = 5;
const loanFine = (l: any, at = new Date()) => {
  const late = Math.floor((at.getTime() - new Date(`${String(l.due_date).slice(0, 10)}T23:59:59Z`).getTime()) / 86_400_000);
  return late > 0 ? round2(late * FINE_PER_DAY) : 0;
};

library.get("/loans", authorize(P.LIBRARY_READ), h((req, res) => {
  const scope = resolveScope(req);
  let rows = db.all<any>("library_loans");
  if (!scope.all) rows = rows.filter((l) => scope.studentIds.has(String(l.borrower_student_id)) || (l.borrower_staff_id && l.borrower_staff_id === scope.referenceId));
  if (req.query.status === "overdue") rows = rows.filter((l) => l.status === "issued" && loanFine(l) > 0);
  else if (req.query.status) rows = rows.filter((l) => l.status === req.query.status);
  const p = paginate(rows.map((l) => ({ ...l, book: db.get<any>("library_books", l.book_id)?.title || null, accruedFine: l.status === "issued" ? loanFine(l) : l.fine_amount || 0 })), req);
  res.json({ success: true, data: p.data, pagination: p.pagination });
}));

library.post("/loans", authorize(P.LIBRARY_WRITE), h(async (req, res) => {
  const body = parse(z.object({ book_id: id, borrower_student_id: id.optional(), borrower_staff_id: id.optional(), due_date: isoDate }).refine((b) => !!b.borrower_student_id !== !!b.borrower_staff_id, "Give exactly one borrower"), req.body);
  const book = db.must<any>("library_books", body.book_id, "Book");
  if (Number(book.available_copies || 0) <= 0) throw new AppError(409, "No copies available");
  if (body.borrower_student_id) activeStudent(body.borrower_student_id);
  if (body.borrower_staff_id) db.must("staff", body.borrower_staff_id, "Staff");
  const open = db.all<any>("library_loans", (l) => l.status === "issued" && (l.borrower_student_id === body.borrower_student_id && !!body.borrower_student_id || l.borrower_staff_id === body.borrower_staff_id && !!body.borrower_staff_id));
  if (open.length >= 3) throw new AppError(409, "Borrower already has 3 books on loan");
  if (open.some((l) => l.book_id === book.id)) throw new AppError(409, "Borrower already has this book");
  db.update("library_books", book.id, { available_copies: Number(book.available_copies) - 1 });
  const row = db.insert("library_loans", { ...body, issued_at: new Date(), fine_amount: 0, status: "issued", issued_by: req.user?.id || null });
  res.status(201).json({ success: true, data: row });
}));

library.post("/loans/:id/return", authorize(P.LIBRARY_WRITE), h(async (req, res) => {
  const body = parse(z.object({ waiveFine: z.boolean().default(false), condition: z.enum(["good", "damaged", "lost"]).default("good") }), req.body || {});
  const l = db.must<any>("library_loans", req.params.id, "Loan");
  if (l.status !== "issued") throw new AppError(409, "Loan is already closed");
  const fine = body.waiveFine ? 0 : loanFine(l);
  const book = db.get<any>("library_books", l.book_id);
  if (book && body.condition !== "lost") db.update("library_books", book.id, { available_copies: Number(book.available_copies || 0) + 1 });
  if (book && body.condition === "lost") db.update("library_books", book.id, { total_copies: Math.max(0, Number(book.total_copies || 0) - 1) });
  const row = db.update("library_loans", l.id, { status: body.condition === "lost" ? "lost" : "returned", returned_at: new Date(), fine_amount: fine, condition: body.condition, fine_waived: body.waiveFine, returned_to: req.user?.id || null });
  if (body.waiveFine && loanFine(l) > 0) await audit(req, "library.fine_waived", "LibraryLoan", l.id, { fine: loanFine(l) });
  res.json({ success: true, data: row });
}));

export default router;
