import { Request, Response, NextFunction, Router, RequestHandler } from "express";
import { z, ZodTypeAny } from "zod";
import { container } from "../composition/container";
import { db, serial } from "../application/modules/store";
import { AppError } from "../middlewares/errorHandler";
import { authorize } from "../middlewares/authMiddleware";
import { PermissionCode } from "../domain/rbac/Permissions";
import { TenantRlsTableName } from "../infrastructure/persistence/postgres/schema";

/**
 * HTTP module kit: route helpers shared by the Phase C modules (fees, academics, admissions, HR, …).
 * All data access goes through the tenant store, which enforces the RLS tenant context set by
 * `tenantResolver`; every route declares its permission (see scripts/check-route-authz.ts).
 */

export const tenantKey = (req: Request): string =>
  req.tenant?.subdomain || req.resolvedTenantSlug || (req.user as any)?.tenantId || "";

/** Wraps an async handler so thrown errors reach the error middleware. */
export const h =
  (fn: (req: Request, res: Response) => Promise<unknown> | unknown): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req, res)).catch(next);

/** Validates input with zod and throws a 400 listing every problem. */
export function parse<S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const msg = r.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
    throw new AppError(400, msg);
  }
  return r.data;
}

export async function audit(req: Request, action: string, entityType: string, entityId: string | null, metadata: Record<string, unknown> = {}) {
  await container.audit.record({
    tenantId: tenantKey(req),
    actorUserId: req.user?.id || null,
    impersonatedByAdminId: req.user?.impersonatedBy || null,
    action,
    entityType,
    entityId,
    ipAddress: req.ip || null,
    metadata: { ...metadata, actorRole: req.user?.role },
  });
}

export function paginate<T>(rows: T[], req: Request) {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  return {
    data: rows.slice((page - 1) * limit, page * limit),
    pagination: { page, limit, total: rows.length, pages: Math.max(1, Math.ceil(rows.length / limit)) },
  };
}

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
export const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM");
export const hhmm = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
export const money = z.coerce.number().min(0).max(100_000_000);
export const id = z.string().min(1).max(64);

export interface CrudOptions<S extends z.ZodObject<any>> {
  table: TenantRlsTableName;
  entity: string;
  read: PermissionCode;
  write: PermissionCode;
  remove?: PermissionCode;
  schema: S;
  /** Equality filters accepted from the query string. */
  filters?: string[];
  /** Fields matched by ?search= (case-insensitive substring). */
  search?: string[];
  sort?: (a: any, b: any) => number;
  /** Extra checks / derived fields before insert or update (throw AppError to reject). */
  prepare?: (data: z.infer<S>, req: Request, existing?: any) => Record<string, any>;
  beforeDelete?: (row: any, req: Request) => void;
  serialize?: (row: any, req: Request) => any;
}

/**
 * Mounts list / get / create / update / delete for a simple tenant entity.
 * Permissions are mandatory parameters, so a CRUD mount can never be unauthenticated.
 */
export function crud<S extends z.ZodObject<any>>(router: Router, path: string, o: CrudOptions<S>) {
  const out = (row: any, req: Request) => (o.serialize ? o.serialize(row, req) : row);

  router.get(path, authorize(o.read), h((req, res) => {
    let rows = db.all<any>(o.table);
    for (const f of o.filters || []) {
      const v = req.query[f];
      if (v !== undefined && v !== "") rows = rows.filter((r) => String(r[f]) === String(v));
    }
    const q = String(req.query.search || "").trim().toLowerCase().slice(0, 100);
    if (q && o.search?.length) rows = rows.filter((r) => o.search!.some((f) => String(r[f] ?? "").toLowerCase().includes(q)));
    rows.sort(o.sort || ((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
    const p = paginate(rows, req);
    res.json({ success: true, data: p.data.map((r) => out(r, req)), pagination: p.pagination });
  }));

  router.get(`${path}/:id`, authorize(o.read), h((req, res) => {
    res.json({ success: true, data: out(db.must(o.table, req.params.id, o.entity), req) });
  }));

  router.post(path, authorize(o.write), h(async (req, res) => {
    const data = parse(o.schema, req.body);
    const row = db.insert(o.table, { ...(o.prepare ? o.prepare(data, req) : data), createdBy: req.user?.id || null });
    await audit(req, `${o.entity}.created`, o.entity, row.id);
    res.status(201).json({ success: true, data: out(row, req) });
  }));

  router.put(`${path}/:id`, authorize(o.write), h(async (req, res) => {
    const existing = db.must(o.table, req.params.id, o.entity);
    const data = parse(o.schema.partial(), req.body);
    const patch = o.prepare ? o.prepare(data as z.infer<S>, req, existing) : data;
    const row = db.update(o.table, req.params.id, { ...patch, modifiedBy: req.user?.id || null });
    await audit(req, `${o.entity}.updated`, o.entity, req.params.id, { fields: Object.keys(patch) });
    res.json({ success: true, data: out(row, req) });
  }));

  router.delete(`${path}/:id`, authorize(o.remove || o.write), h(async (req, res) => {
    const existing = db.must(o.table, req.params.id, o.entity);
    o.beforeDelete?.(existing, req);
    db.remove(o.table, req.params.id);
    await audit(req, `${o.entity}.deleted`, o.entity, req.params.id);
    res.json({ success: true, message: `${o.entity} deleted` });
  }));
}

export { db, serial };
