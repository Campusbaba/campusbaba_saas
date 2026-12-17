"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Pencil, Trash2, RefreshCw } from "lucide-react";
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

  const remove = async (row: any) => {
    if (!confirm("Delete this record? This cannot be undone.")) return;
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

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">{title}</h3>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        <div className="flex gap-2">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" className="h-8 w-48" />
          <Button size="sm" variant="outline" onClick={load} disabled={loading} aria-label="Refresh">
            <RefreshCw size={14} />
          </Button>
          {!readOnly && (
            <Button size="sm" onClick={() => openForm()}>
              <Plus size={14} /> Add
            </Button>
          )}
        </div>
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((c) => (
                <TableHead key={c.key}>{c.label}</TableHead>
              ))}
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={columns.length + 1} className="text-center text-xs text-muted-foreground py-6">
                  {loading ? "Loading…" : "Nothing here yet."}
                </TableCell>
              </TableRow>
            )}
            {visible.map((r) => (
              <TableRow key={idOf(r)}>
                {columns.map((c) => (
                  <TableCell key={c.key} className="text-xs">
                    {c.render ? c.render(r) : optLabel(c.key, r[c.key]) ?? (typeof r[c.key] === "boolean" ? (r[c.key] ? "Yes" : "No") : String(r[c.key] ?? "—"))}
                  </TableCell>
                ))}
                <TableCell className="whitespace-nowrap text-right">
                  {rowActions?.(r, load)}
                  {!readOnly && (
                    <>
                      <Button size="icon" variant="ghost" onClick={() => openForm(r)} aria-label="Edit">
                        <Pencil size={14} />
                      </Button>
                      <Button size="icon" variant="ghost" onClick={() => remove(r)} aria-label="Delete">
                        <Trash2 size={14} />
                      </Button>
                    </>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{idOf(editing) ? `Edit ${title}` : `New ${title}`}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            {fields
              .filter((f) => !(f.createOnly && idOf(editing)))
              .map((f) => (
                <div key={f.key} className="grid gap-1">
                  <Label className="text-xs">
                    {f.label}
                    {f.required && " *"}
                  </Label>
                  {f.type === "select" ? (
                    <select className="h-9 rounded-md border bg-background px-2 text-sm" value={form[f.key] ?? ""} onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))}>
                      <option value="">—</option>
                      {(opts[f.key] || []).map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : f.type === "checkbox" ? (
                    <input type="checkbox" className="h-4 w-4" checked={!!form[f.key]} onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.checked }))} />
                  ) : f.type === "textarea" || f.type === "json" ? (
                    <Textarea rows={f.type === "json" ? 5 : 4} className={f.type === "json" ? "font-mono text-xs" : ""} value={form[f.key] ?? ""} placeholder={f.placeholder} onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))} />
                  ) : (
                    <Input type={f.type || "text"} value={form[f.key] ?? ""} placeholder={f.placeholder} onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))} />
                  )}
                  {f.help && <p className="text-[11px] text-muted-foreground">{f.help}</p>}
                </div>
              ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={busy}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Simple page shell used by the module pages. */
export function ModuleTabs({ tabs, initial }: { tabs: { key: string; label: string; content: React.ReactNode }[]; initial?: string }) {
  const [active, setActive] = useState(initial || tabs[0]?.key);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1 border-b">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setActive(t.key)}
            className={`px-3 py-2 text-sm -mb-px border-b-2 ${active === t.key ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.find((t) => t.key === active)?.content}
    </div>
  );
}
