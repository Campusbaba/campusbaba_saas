"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Download, Inbox, Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/reusable/ConfirmDialog";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/lib/toast";
import { errMsg, idOf, invalidateOptions, mApi, type Option } from "@/lib/moduleApi";

export type FieldType = "text" | "number" | "date" | "time" | "select" | "checkbox" | "textarea" | "json";
export interface Field {
  key: string;
  label: string;
  type?: FieldType;
  required?: boolean;
  options?: Option[] | (() => Promise<Option[]>);
  placeholder?: string;
  help?: string;
  /** Only shown when creating. */
  createOnly?: boolean;
}
export interface Column {
  key: string;
  label: string;
  render?: (row: any) => React.ReactNode;
}

interface Props {
  endpoint: string;
  title: string;
  description?: string;
  columns: Column[];
  fields: Field[];
  defaults?: Record<string, unknown>;
  filters?: Record<string, unknown>;
  /** Option caches to drop after a change (e.g. "subjects"). */
  invalidates?: string;
  rowActions?: (row: any, reload: () => void) => React.ReactNode;
  readOnly?: boolean;
}

function useOptions(fields: Field[]) {
  const [opts, setOpts] = useState<Record<string, Option[]>>({});
  useEffect(() => {
    fields.forEach((f) => {
      if (!f.options) return;
      if (Array.isArray(f.options)) setOpts((o) => ({ ...o, [f.key]: f.options as Option[] }));
      else f.options().then((list) => setOpts((o) => ({ ...o, [f.key]: list })));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return opts;
}

function toPayload(fields: Field[], form: Record<string, any>) {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const v = form[f.key];
    if (f.type === "checkbox") out[f.key] = !!v;
    else if (v === "" || v === undefined || v === null) continue;
    else if (f.type === "number") out[f.key] = Number(v);
    else if (f.type === "json") {
      try {
        out[f.key] = typeof v === "string" ? JSON.parse(v) : v;
      } catch {
        throw new Error(`${f.label}: invalid JSON`);
      }
    } else out[f.key] = v;
  }
  return out;
}

/** Generic list / create / edit / delete screen for a module endpoint mounted with crud(). */
export function ResourceManager({ endpoint, title, description, columns, fields, defaults = {}, filters, invalidates, rowActions, readOnly }: Props) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState(false);
  const opts = useOptions(fields);
  const filterKey = JSON.stringify(filters || {});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await mApi.list(endpoint, filters));
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint, filterKey]);
  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
  }, [rows, search]);

  const openForm = (row?: any) => {
    const base: Record<string, any> = { ...defaults };
    for (const f of fields) {
      const v = row ? row[f.key] : base[f.key];
      base[f.key] = f.type === "json" ? (v === undefined ? "" : JSON.stringify(v, null, 2)) : f.type === "date" && v ? String(v).slice(0, 10) : v ?? (f.type === "checkbox" ? false : "");
    }
    setForm(base);
    setEditing(row || {});
  };

  const save = async () => {
    setBusy(true);
    try {
      const isNew = !idOf(editing);
      const payload = toPayload(isNew ? fields : fields.filter((f) => !f.createOnly), form);
      if (isNew) await mApi.post(endpoint, payload);
      else await mApi.put(`${endpoint}/${idOf(editing)}`, payload);
      toast.success(isNew ? `${title}: created` : `${title}: saved`);
      if (invalidates) invalidateOptions(invalidates);
      setEditing(null);
      load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const [pendingDelete, setPendingDelete] = useState<any | null>(null);
  const [page, setPage] = useState(1);
  const PAGE = 25;
  useEffect(() => setPage(1), [search, filterKey]);

  const remove = async (row: any) => {
    setPendingDelete(null);
    try {
      await mApi.del(`${endpoint}/${idOf(row)}`);
      if (invalidates) invalidateOptions(invalidates);
      toast.success("Deleted");
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const optLabel = (key: string, v: unknown) => opts[key]?.find((o) => o.value === String(v))?.label;
  const cellText = (c: Column, r: any) =>
    optLabel(c.key, r[c.key]) ?? (typeof r[c.key] === "boolean" ? (r[c.key] ? "Yes" : "No") : r[c.key] === null || r[c.key] === undefined || r[c.key] === "" ? "—" : typeof r[c.key] === "object" ? JSON.stringify(r[c.key]) : String(r[c.key]));
  const pages = Math.max(1, Math.ceil(visible.length / PAGE));
  const pageRows = visible.slice((page - 1) * PAGE, page * PAGE);

  /** CSV of the visible rows. Cells that start with = + - @ are prefixed so spreadsheets don't run them as formulas. */
  const exportCsv = () => {
    const safe = (v: string) => {
      const t = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
      return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const lines = [columns.map((c) => safe(c.label)).join(","), ...visible.map((r) => columns.map((c) => safe(cellText(c, r))).join(","))];
    const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };

  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold">{title}</h3>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular">{visible.length}</span>
          </div>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" className="h-8 w-44 pl-8 sm:w-56" aria-label={`Search ${title}`} />
          </div>
          <Button size="sm" variant="outline" className="size-8 p-0" onClick={load} disabled={loading} aria-label="Refresh" title="Refresh">
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          </Button>
          <Button size="sm" variant="outline" className="size-8 p-0" onClick={exportCsv} disabled={!visible.length} aria-label="Export CSV" title="Export CSV">
            <Download className="size-3.5" />
          </Button>
          {!readOnly && (
            <Button size="sm" onClick={() => openForm()}>
              <Plus className="size-4" /> Add {title.toLowerCase()}
            </Button>
          )}
        </div>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-surface-2 hover:bg-surface-2">
              {columns.map((c) => (
                <TableHead key={c.key} className="h-9 whitespace-nowrap text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{c.label}</TableHead>
              ))}
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && rows.length === 0 &&
              [0, 1, 2, 3].map((i) => (
                <TableRow key={`sk-${i}`}>
                  {columns.map((c) => (
                    <TableCell key={c.key}><div className="skeleton h-4 w-3/4" /></TableCell>
                  ))}
                  <TableCell />
                </TableRow>
              ))}
            {!loading && visible.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={columns.length + 1}>
                  <div className="flex flex-col items-center py-10 text-center">
                    <span className="mb-3 grid size-10 place-items-center rounded-full bg-muted"><Inbox className="size-5 text-muted-foreground" /></span>
                    <p className="text-sm font-medium">{search ? "No matches" : `No ${title.toLowerCase()} yet`}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{search ? "Try a different search." : readOnly ? "Records appear here when they are created." : "Add the first one to get started."}</p>
                    {!search && !readOnly && (
                      <Button size="sm" variant="outline" className="mt-4" onClick={() => openForm()}>
                        <Plus className="size-4" /> Add {title.toLowerCase()}
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            )}
            {pageRows.map((r) => (
              <TableRow key={idOf(r)} className="group">
                {columns.map((c) => (
                  <TableCell key={c.key} className="text-[13px]">
                    {c.render ? c.render(r) : cellText(c, r)}
                  </TableCell>
                ))}
                <TableCell className="whitespace-nowrap text-right">
                  <div className="flex items-center justify-end gap-0.5">
                    {rowActions?.(r, load)}
                    {!readOnly && (
                      <>
                        <Button size="icon" variant="ghost" className="size-8" onClick={() => openForm(r)} aria-label="Edit" title="Edit">
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button size="icon" variant="ghost" className="size-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={() => setPendingDelete(r)} aria-label="Delete" title="Delete">
                          <Trash2 className="size-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between border-t px-4 py-2.5 text-xs text-muted-foreground">
          <span className="tabular">
            {(page - 1) * PAGE + 1}–{Math.min(page * PAGE, visible.length)} of {visible.length}
          </span>
          <div className="flex items-center gap-1">
            <Button size="icon" variant="outline" className="size-7" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page">
              <ChevronLeft className="size-3.5" />
            </Button>
            <span className="px-2 tabular">{page} / {pages}</span>
            <Button size="icon" variant="outline" className="size-7" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} aria-label="Next page">
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => remove(pendingDelete)}
        title={`Delete ${title.toLowerCase()}?`}
        message="This record will be removed permanently. This cannot be undone."
        confirmText="Delete"
      />

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[88vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{idOf(editing) ? `Edit ${title.toLowerCase()}` : `New ${title.toLowerCase()}`}</DialogTitle>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            {fields
              .filter((f) => !(f.createOnly && idOf(editing)))
              .map((f) => (
                <div key={f.key} className={cn("grid gap-1.5", f.type === "checkbox" && "flex items-center gap-2")}>
                  {f.type === "checkbox" ? (
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                      <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={!!form[f.key]} onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.checked }))} />
                      {f.label}
                    </label>
                  ) : (
                    <Label className="text-xs font-medium">
                      {f.label}
                      {f.required && <span className="text-destructive"> *</span>}
                    </Label>
                  )}
                  {f.type === "select" ? (
                    <select
                      required={f.required}
                      className="h-9 rounded-md border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40"
                      value={form[f.key] ?? ""}
                      onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))}
                    >
                      <option value="">Select…</option>
                      {(opts[f.key] || []).map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : f.type === "checkbox" ? null : f.type === "textarea" || f.type === "json" ? (
                    <Textarea rows={f.type === "json" ? 5 : 4} required={f.required} className={f.type === "json" ? "font-mono text-xs" : ""} value={form[f.key] ?? ""} placeholder={f.placeholder} onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))} />
                  ) : (
                    <Input type={f.type || "text"} required={f.required} value={form[f.key] ?? ""} placeholder={f.placeholder} onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))} />
                  )}
                  {f.help && <p className="text-[11px] text-muted-foreground">{f.help}</p>}
                </div>
              ))}
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Tabs for module pages. The active tab is kept in the URL (?tab=…) so it survives reloads and can be linked to. */
type TabsProps = { tabs: { key: string; label: string; content: React.ReactNode }[]; initial?: string };
export function ModuleTabs(props: TabsProps) {
  return (
    <Suspense fallback={<div className="skeleton h-10 w-full max-w-md rounded-xl" />}>
      <ModuleTabsInner {...props} />
    </Suspense>
  );
}

function ModuleTabsInner({ tabs, initial }: TabsProps) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const fromUrl = params.get("tab");
  const valid = (k?: string | null) => !!k && tabs.some((t) => t.key === k);
  const [active, setActive] = useState<string>(valid(fromUrl) ? fromUrl! : initial || tabs[0]?.key);
  useEffect(() => {
    if (valid(fromUrl) && fromUrl !== active) setActive(fromUrl!);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromUrl]);
  const select = (key: string) => {
    setActive(key);
    const q = new URLSearchParams(params.toString());
    q.set("tab", key);
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };
  return (
    <div className="space-y-4">
      <div className="-mx-1 overflow-x-auto px-1">
        <div className="inline-flex min-w-full gap-1 rounded-xl border bg-card p-1 shadow-[var(--shadow-card)] sm:min-w-0" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active === t.key}
              onClick={() => select(t.key)}
              className={cn(
                "whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer",
                active === t.key ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div role="tabpanel" className="animate-in-page" key={active}>
        {tabs.find((t) => t.key === active)?.content}
      </div>
    </div>
  );
}
