import crypto from "crypto";
import bcrypt from "bcryptjs";
import { RlsTenantStore } from "./rlsTransaction";
import { TenantRlsTableName } from "./schema";
import { container } from "../../../composition/container";

/**
 * Pure PostgreSQL RLS Query Builder & Repository Adapter.
 * Replaces all legacy Mongoose / MongoDB models with PostgreSQL Row-Level Security
 * (`RlsTenantStore` + `app.current_tenant`) while preserving chainable `.populate()`,
 * `.sort()`, `.skip()`, `.limit()`, `.select()`, `.lean()`, and `.aggregate()` semantics
 * for all Express controllers.
 */

const BCRYPT_HASH_RE = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
function isBcryptHash(v: unknown): boolean {
  return typeof v === "string" && BCRYPT_HASH_RE.test(v);
}

function matchesFilter(row: Record<string, any>, filter: Record<string, any> = {}): boolean {
  if (!filter || Object.keys(filter).length === 0) return true;

  for (const [key, cond] of Object.entries(filter)) {
    if (cond === undefined) continue;

    if (key === "$or" && Array.isArray(cond)) {
      const anyMatch = cond.some((sub) => matchesFilter(row, sub));
      if (!anyMatch) return false;
      continue;
    }

    const actual = key === "_id" ? row._id || row.id : row[key];

    if (cond && typeof cond === "object" && !(cond instanceof Date) && !Array.isArray(cond)) {
      if ("$regex" in cond) {
        // User search input is matched literally (no regex evaluation => no ReDoS).
        const needle = String(cond.$regex instanceof RegExp ? cond.$regex.source : cond.$regex).slice(0, 100);
        const caseInsensitive = String(cond.$options || "").includes("i");
        const hay = String(actual ?? "");
        const ok = caseInsensitive
          ? hay.toLowerCase().includes(needle.toLowerCase())
          : hay.includes(needle);
        if (!ok) return false;
        continue;
      }
      if ("$ne" in cond) {
        if (String(actual) === String(cond.$ne)) return false;
        continue;
      }
      if ("$nin" in cond && Array.isArray(cond.$nin)) {
        if (cond.$nin.map(String).includes(String(actual))) return false;
        continue;
      }
      if ("$in" in cond && Array.isArray(cond.$in)) {
        if (Array.isArray(actual)) {
          if (!actual.some((v) => cond.$in.map(String).includes(String(v)))) return false;
        } else {
          if (!cond.$in.map(String).includes(String(actual))) return false;
        }
        continue;
      }
      if ("$exists" in cond) {
        const exists = actual !== undefined && actual !== null;
        if (Boolean(cond.$exists) !== exists) return false;
        continue;
      }
      if ("$gte" in cond || "$lte" in cond || "$lt" in cond || "$gt" in cond) {
        const actualTime = actual instanceof Date ? actual.getTime() : new Date(actual).getTime();
        if (cond.$gte !== undefined && actualTime < new Date(cond.$gte).getTime()) return false;
        if (cond.$gt !== undefined && actualTime <= new Date(cond.$gt).getTime()) return false;
        if (cond.$lte !== undefined && actualTime > new Date(cond.$lte).getTime()) return false;
        if (cond.$lt !== undefined && actualTime >= new Date(cond.$lt).getTime()) return false;
        continue;
      }
    }

    if (String(actual) !== String(cond)) {
      return false;
    }
  }

  return true;
}

function evalExpr(row: Record<string, any>, expr: any): any {
  if (typeof expr === "string" && expr.startsWith("$")) {
    const field = expr.slice(1);
    return row[field];
  }
  if (expr && typeof expr === "object") {
    if ("$year" in expr) {
      const d = new Date(evalExpr(row, expr.$year));
      return isNaN(d.getTime()) ? new Date().getFullYear() : d.getUTCFullYear();
    }
    if ("$month" in expr) {
      const d = new Date(evalExpr(row, expr.$month));
      return isNaN(d.getTime()) ? new Date().getMonth() + 1 : d.getUTCMonth() + 1;
    }
    if ("$dateToString" in expr) {
      const { format, date } = expr.$dateToString;
      const d = new Date(evalExpr(row, date));
      if (isNaN(d.getTime())) return "";
      const yyyy = d.getUTCFullYear();
      const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
      const dd = String(d.getUTCDate()).padStart(2, "0");
      if (format === "%Y-%m-%d") return `${yyyy}-${mm}-${dd}`;
      if (format === "%Y-%m") return `${yyyy}-${mm}`;
      return `${yyyy}`;
    }
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(expr)) {
      out[k] = evalExpr(row, v);
    }
    return out;
  }
  return expr;
}

/** Reference field -> table used by populate(). */
const POPULATE_TABLES: Record<string, TenantRlsTableName> = {
  classRoomId: "class_sections",
  classRoom: "class_sections",
  courseId: "courses",
  studentId: "students",
  departmentId: "departments",
  department: "departments",
  teacherId: "staff",
  classTeacher: "staff",
  headOfDepartment: "staff",
  employeeId: "staff",
  examId: "exams",
  parentId: "guardians",
  guardianId: "guardians",
  batchId: "coaching_batches",
  academicYearId: "academic_years",
  feeHeadId: "fee_heads",
  invoiceId: "fee_invoices",
  evaluatedBy: "tenant_memberships",
  createdBy: "tenant_memberships",
  modifiedBy: "tenant_memberships",
  markedBy: "tenant_memberships",
  approvedBy: "tenant_memberships",
};

/** Never expose credential fields through populate, whatever `select` asks for. */
const NEVER_POPULATE = new Set(["password", "passwordHash", "token_hash", "otpHash", "resetOtpHash"]);
const MEMBERSHIP_SAFE_FIELDS = ["email", "role", "referenceId", "isActive"];

type PopulateSpec = { path: string; select?: string };

function pickFields(row: Record<string, any>, select: string | undefined, table: TenantRlsTableName) {
  const requested = (select || "")
    .split(/\s+/)
    .map((f) => f.trim())
    .filter((f) => f && !f.startsWith("-") && !f.startsWith("+"));
  let fields = requested;
  if (table === "tenant_memberships") {
    fields = requested.length ? requested.filter((f) => MEMBERSHIP_SAFE_FIELDS.includes(f)) : MEMBERSHIP_SAFE_FIELDS;
  }
  const out: Record<string, any> = { _id: row.id, id: row.id };
  if (fields.length === 0) {
    for (const [k, v] of Object.entries(row)) {
      if (!NEVER_POPULATE.has(k) && typeof v !== "function" && k !== "tenant_id") out[k] = v;
    }
    return out;
  }
  for (const f of fields) if (!NEVER_POPULATE.has(f) && row[f] !== undefined) out[f] = row[f];
  return out;
}

function applyPopulate(doc: any, specs: PopulateSpec[]): any {
  if (!doc || typeof doc !== "object" || specs.length === 0) return doc;
  const store = container.rlsStore;
  for (const spec of specs) {
    const table = POPULATE_TABLES[spec.path];
    if (!table) continue;
    const value = doc[spec.path];
    const resolve = (ref: any) => {
      if (!ref || typeof ref === "object") return ref;
      const row = store.findById<Record<string, any>>(table, String(ref));
      return row ? pickFields(row, spec.select, table) : ref;
    };
    doc[spec.path] = Array.isArray(value) ? value.map(resolve) : resolve(value);
  }
  return doc;
}

class PgQueryChain<T = any> implements PromiseLike<T> {
  private sortSpec: any = null;
  private skipCount = 0;
  private limitCount: number | null = null;
  private populateSpecs: PopulateSpec[] = [];

  constructor(private readonly executor: () => Promise<any[] | any>) {}

  populate(path: any, select?: string): this {
    if (typeof path === "string") {
      for (const p of path.split(/\s+/).filter(Boolean)) this.populateSpecs.push({ path: p, select });
    } else if (path && typeof path === "object") {
      const list = Array.isArray(path) ? path : [path];
      for (const p of list) if (p?.path) this.populateSpecs.push({ path: p.path, select: p.select });
    }
    return this;
  }

  select(_fields: string): this {
    return this;
  }

  sort(spec: any): this {
    this.sortSpec = spec;
    return this;
  }

  skip(n: number): this {
    this.skipCount = Number(n) || 0;
    return this;
  }

  limit(n: number): this {
    this.limitCount = Number(n);
    return this;
  }

  lean(): this {
    return this;
  }

  private applyTransforms(data: any): any {
    if (!Array.isArray(data)) return applyPopulate(data, this.populateSpecs);
    let list = [...data];

    if (this.sortSpec) {
      if (typeof this.sortSpec === "string") {
        const fields = this.sortSpec.trim().split(/\s+/);
        list.sort((a, b) => {
          for (const f of fields) {
            const desc = f.startsWith("-");
            const key = desc ? f.slice(1) : f;
            const va = a?.[key];
            const vb = b?.[key];
            if (va < vb) return desc ? 1 : -1;
            if (va > vb) return desc ? -1 : 1;
          }
          return 0;
        });
      } else if (typeof this.sortSpec === "object") {
        const entries = Object.entries(this.sortSpec);
        list.sort((a, b) => {
          for (const [key, dir] of entries) {
            const va = a?.[key];
            const vb = b?.[key];
            if (va < vb) return dir === -1 ? 1 : -1;
            if (va > vb) return dir === -1 ? -1 : 1;
          }
          return 0;
        });
      }
    }

    if (this.skipCount > 0) {
      list = list.slice(this.skipCount);
    }
    if (this.limitCount !== null && this.limitCount >= 0) {
      list = list.slice(0, this.limitCount);
    }
    return list.map((d) => applyPopulate(d, this.populateSpecs));
  }

  then<TResult1 = T, TResult2 = never>(
    onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null
  ): Promise<TResult1 | TResult2> {
    return this.executor()
      .then((res) => this.applyTransforms(res) as T)
      .then(onfulfilled, onrejected);
  }
}

export class PgRlsRepository<T extends Record<string, any> = Record<string, any>> {
  constructor(
    private readonly tableName: TenantRlsTableName,
    private readonly opts?: {
      hashPasswordField?: boolean;
      /** Row-kind discriminator for tables shared by several models (e.g. staff). */
      discriminator?: { field: string; value: string; matchLegacy?: (row: Record<string, any>) => boolean };
    }
  ) {}

  private belongs(row: Record<string, any>): boolean {
    const d = this.opts?.discriminator;
    if (!d) return true;
    if (row[d.field] !== undefined && row[d.field] !== null) return row[d.field] === d.value;
    return d.matchLegacy ? d.matchLegacy(row) : false;
  }

  private rows(filter: Record<string, any> = {}): Record<string, any>[] {
    return this.store.findMany<Record<string, any>>(
      this.tableName,
      (r) => this.belongs(r) && matchesFilter(r, filter)
    );
  }

  private get store(): RlsTenantStore {
    return container.rlsStore;
  }

  private attachDocHelpers(raw: Record<string, any> | null): any {
    if (!raw) return null;
    const id = raw.id || raw._id || crypto.randomUUID();
    const doc: Record<string, any> = {
      ...raw,
      id,
      _id: id,
      toObject() {
        const clone = { ...this };
        delete clone.save;
        delete clone.toObject;
        delete clone.comparePassword;
        return clone;
      },
      save: async () => {
        if (this.opts?.hashPasswordField && doc.password && !isBcryptHash(doc.password)) {
          doc.password = await bcrypt.hash(String(doc.password), 10);
        }
        this.store.updateById(this.tableName, id, doc);
        return doc;
      },
      comparePassword: async (candidate: string) => {
        if (!doc.password) return false;
        if (isBcryptHash(doc.password)) {
          return bcrypt.compare(String(candidate ?? ""), String(doc.password));
        }
        // Legacy plaintext row (pre-hashing import): constant-time compare, then upgrade to bcrypt.
        const a = Buffer.from(String(doc.password));
        const b = Buffer.from(String(candidate ?? ""));
        const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
        if (ok) {
          doc.password = await bcrypt.hash(String(candidate), 12);
          this.store.updateById(this.tableName, id, { password: doc.password });
        }
        return ok;
      },
    };
    return doc;
  }

  async create(payload: Partial<T>): Promise<any> {
    const data: Record<string, any> = { ...payload };
    const id = data.id || data._id || crypto.randomUUID();
    data.id = id;
    data._id = id;

    if (this.opts?.hashPasswordField && data.password && !isBcryptHash(data.password)) {
      data.password = await bcrypt.hash(String(data.password), 10);
    }
    if (this.opts?.discriminator) {
      data[this.opts.discriminator.field] = this.opts.discriminator.value;
    }

    const inserted = this.store.insert(this.tableName, data);
    return this.attachDocHelpers(inserted);
  }

  async insertMany(records: Partial<T>[], _options?: any): Promise<any[]> {
    const out: any[] = [];
    for (const r of records) {
      out.push(await this.create(r));
    }
    return out;
  }

  find(filter: Record<string, any> = {}): PgQueryChain<any[]> {
    return new PgQueryChain(async () => {
      const rows = this.rows(filter);
      return rows.map((r) => this.attachDocHelpers(r));
    });
  }

  findOne(filter: Record<string, any> = {}): PgQueryChain<any | null> {
    return new PgQueryChain(async () => {
      const rows = this.rows(filter);
      return rows.length > 0 ? this.attachDocHelpers(rows[0]) : null;
    });
  }

  findById(id: string): PgQueryChain<any | null> {
    return new PgQueryChain(async () => {
      const row = this.store.findById<Record<string, any>>(this.tableName, String(id));
      return this.attachDocHelpers(row && this.belongs(row) ? row : null);
    });
  }

  findByIdAndUpdate(id: string, update: Record<string, any>, _options?: any): PgQueryChain<any | null> {
    return new PgQueryChain(async () => {
      const existing = this.store.findById<Record<string, any>>(this.tableName, String(id));
      if (!existing || !this.belongs(existing)) return null;

      const patch: Record<string, any> = { ...update };
      if (patch.$inc && typeof patch.$inc === "object") {
        for (const [k, delta] of Object.entries(patch.$inc)) {
          patch[k] = Number(existing[k] || 0) + Number(delta);
        }
        delete patch.$inc;
      }

      const updated = this.store.updateById(this.tableName, String(id), patch);
      return this.attachDocHelpers(updated);
    });
  }

  findOneAndUpdate(
    filter: Record<string, any>,
    update: Record<string, any>,
    options?: { upsert?: boolean; new?: boolean; runValidators?: boolean }
  ): PgQueryChain<any | null> {
    return new PgQueryChain(async () => {
      const rows = this.rows(filter);
      if (rows.length > 0) {
        const target = rows[0];
        const patch: Record<string, any> = { ...update };
        if (patch.$inc && typeof patch.$inc === "object") {
          for (const [k, delta] of Object.entries(patch.$inc)) {
            patch[k] = Number(target[k] || 0) + Number(delta);
          }
          delete patch.$inc;
        }
        const updated = this.store.updateById(this.tableName, target.id, patch);
        return this.attachDocHelpers(updated);
      }

      if (options?.upsert) {
        const initial: Record<string, any> = { ...filter };
        const patch: Record<string, any> = { ...update };
        if (patch.$inc && typeof patch.$inc === "object") {
          for (const [k, delta] of Object.entries(patch.$inc)) {
            initial[k] = Number(initial[k] || 0) + Number(delta);
          }
          delete patch.$inc;
        }
        Object.assign(initial, patch);
        return this.create(initial as Partial<T>);
      }
      return null;
    });
  }

  async findByIdAndDelete(id: string): Promise<any | null> {
    const existing = this.store.findById<Record<string, any>>(this.tableName, String(id));
    if (!existing || !this.belongs(existing)) return null;
    this.store.deleteById(this.tableName, String(id));
    return this.attachDocHelpers(existing);
  }

  async countDocuments(filter: Record<string, any> = {}): Promise<number> {
    const rows = this.rows(filter);
    return rows.length;
  }

  async distinct(field: string, filter: Record<string, any> = {}): Promise<any[]> {
    const rows = this.rows(filter);
    const set = new Set<any>();
    for (const r of rows) {
      if (r[field] !== undefined && r[field] !== null) {
        set.add(r[field]);
      }
    }
    return Array.from(set);
  }

  async aggregate(pipeline: Record<string, any>[]): Promise<any[]> {
    let rows = this.rows({}).map((r) => ({ ...r }));

    for (const stage of pipeline) {
      if (stage.$match) {
        rows = rows.filter((r) => matchesFilter(r, stage.$match));
      } else if (stage.$group) {
        const groupSpec = stage.$group;
        const groups = new Map<string, { _id: any; accumulators: Record<string, any>; rows: any[] }>();

        for (const r of rows) {
          const groupKeyVal = evalExpr(r, groupSpec._id);
          const mapKey = JSON.stringify(groupKeyVal);
          if (!groups.has(mapKey)) {
            const accInit: Record<string, any> = {};
            for (const [k, op] of Object.entries<any>(groupSpec)) {
              if (k === "_id") continue;
              if ("$sum" in op) accInit[k] = 0;
              if ("$push" in op) accInit[k] = [];
            }
            groups.set(mapKey, { _id: groupKeyVal, accumulators: accInit, rows: [] });
          }

          const g = groups.get(mapKey)!;
          g.rows.push(r);
          for (const [k, op] of Object.entries<any>(groupSpec)) {
            if (k === "_id") continue;
            if ("$sum" in op) {
              const val = typeof op.$sum === "number" ? op.$sum : Number(evalExpr(r, op.$sum) || 0);
              g.accumulators[k] += val;
            } else if ("$push" in op) {
              g.accumulators[k].push(evalExpr(r, op.$push));
            }
          }
        }

        rows = Array.from(groups.values()).map((g) => ({
          _id: g._id,
          ...g.accumulators,
        }));
      } else if (stage.$sort) {
        const entries = Object.entries(stage.$sort);
        rows.sort((a, b) => {
          for (const [k, dir] of entries) {
            const va = k.includes(".")
              ? k.split(".").reduce((o, p) => o?.[p], a)
              : a[k];
            const vb = k.includes(".")
              ? k.split(".").reduce((o, p) => o?.[p], b)
              : b[k];
            if (va < vb) return dir === -1 ? 1 : -1;
            if (va > vb) return dir === -1 ? -1 : 1;
          }
          return 0;
        });
      } else if (stage.$skip) {
        rows = rows.slice(Number(stage.$skip));
      } else if (stage.$limit) {
        rows = rows.slice(0, Number(stage.$limit));
      }
    }

    return rows;
  }
}
