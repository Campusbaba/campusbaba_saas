import api from "@/lib/axios";

/** Thin JSON helpers for the module endpoints (errors are already normalised by the axios client). */
export const mApi = {
  async list<T = any>(path: string, params?: Record<string, unknown>): Promise<T[]> {
    const res = await api.get(path, { params: { limit: 200, ...(params || {}) } });
    return res.data.data as T[];
  },
  async get<T = any>(path: string, params?: Record<string, unknown>): Promise<T> {
    const res = await api.get(path, { params });
    return res.data.data as T;
  },
  async raw<T = any>(path: string, params?: Record<string, unknown>): Promise<T> {
    const res = await api.get(path, { params });
    return res.data as T;
  },
  async post<T = any>(path: string, body?: unknown): Promise<T> {
    const res = await api.post(path, body ?? {});
    return res.data as T;
  },
  async put<T = any>(path: string, body: unknown): Promise<T> {
    const res = await api.put(path, body);
    return res.data as T;
  },
  async del(path: string): Promise<void> {
    await api.delete(path);
  },
  /** Fetches an authenticated PDF/CSV and opens or downloads it. */
  async open(path: string, download?: string) {
    const res = await api.get(path, { responseType: "blob", timeout: 60000 });
    const url = URL.createObjectURL(res.data as Blob);
    if (download) {
      const a = document.createElement("a");
      a.href = url;
      a.download = download;
      a.click();
    } else {
      window.open(url, "_blank", "noopener");
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },
};

export const idOf = (r: any): string => String(r?.id ?? r?._id ?? "");
export const nameOf = (r: any): string => [r?.firstName, r?.lastName].filter(Boolean).join(" ") || r?.name || r?.title || idOf(r);
export const bdt = (n: unknown) => `৳${Number(n || 0).toLocaleString("en-BD", { maximumFractionDigits: 2 })}`;
export const ymd = (d = new Date()) => d.toISOString().slice(0, 10);
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

export type Option = { value: string; label: string };
/** Cached option loaders for selects. */
const cache = new Map<string, Promise<Option[]>>();
export function loadOptions(key: string, path: string, label: (r: any) => string = nameOf, params?: Record<string, unknown>): Promise<Option[]> {
  if (!cache.has(key)) {
    cache.set(
      key,
      mApi.list(path, params).then((rows) => rows.map((r) => ({ value: idOf(r), label: label(r) }))).catch(() => {
        cache.delete(key);
        return [];
      })
    );
  }
  return cache.get(key)!;
}
export const invalidateOptions = (key?: string) => (key ? cache.delete(key) : cache.clear());

export const OPTIONS = {
  students: () => loadOptions("students", "/students", (s) => `${nameOf(s)} (${s.studentId || ""})`),
  classes: () => loadOptions("classes", "/classrooms", (c) => c.name),
  teachers: () => loadOptions("teachers", "/teachers", (t) => nameOf(t)),
  employees: () => loadOptions("employees", "/employees", (t) => nameOf(t)),
  staff: async () => [...(await OPTIONS.teachers()), ...(await OPTIONS.employees())],
  years: () => loadOptions("years", "/academics/academic-years", (y) => `${y.name}${y.isCurrent ? " (current)" : ""}`),
  classLevels: () => loadOptions("classLevels", "/academics/class-levels", (c) => c.name),
  subjects: () => loadOptions("subjects", "/academics/subjects", (s) => `${s.name} (${s.code})`),
  feeHeads: () => loadOptions("feeHeads", "/fees/heads", (h) => `${h.name} (${h.code})`),
  batches: () => loadOptions("batches", "/coaching/batches", (b) => `${b.name} (${b.batchCode || b.batch_code || ""})`),
  leaveTypes: () => loadOptions("leaveTypes", "/hr/leave-types", (t) => `${t.name} (${t.code})`),
  routes: () => loadOptions("routes", "/operations/transport/routes", (r) => `${r.name} (${r.route_code})`),
};
