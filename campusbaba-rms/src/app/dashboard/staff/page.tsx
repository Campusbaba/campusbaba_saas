"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  listPlatformStaff,
  createPlatformStaff,
  updatePlatformStaff,
  removePlatformStaff,
  type PlatformRole,
} from "@/lib/api";

const ROLES: { value: PlatformRole; label: string; help: string }[] = [
  { value: "owner", label: "Owner", help: "Everything, including staff, governance and purge approval" },
  { value: "ops", label: "Operations", help: "Provision and run tenants, request purges, read-only support sessions" },
  { value: "finance", label: "Finance", help: "Plans, billing settings, payment approvals" },
  { value: "support", label: "Support", help: "Read tenants, read-only impersonation, support tickets" },
  { value: "sales", label: "Sales", help: "Read tenants, provision new organizations" },
  { value: "readonly", label: "Read-only", help: "Dashboards, tenants, billing and audit (no changes)" },
];

interface Staff {
  id: string;
  name: string;
  email: string;
  role: PlatformRole;
  isActive: boolean;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  lockedUntil: string | null;
}

export default function PlatformStaffPage() {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [form, setForm] = useState({ name: "", email: "", role: "support" as PlatformRole, password: "" });
  const [busy, setBusy] = useState(false);

  const load = () =>
    listPlatformStaff()
      .then((r) => setStaff(r.data))
      .catch((e) => toast.error(e?.response?.data?.message || "Could not load staff"));

  useEffect(() => {
    load();
  }, []);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      await load();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || "Action failed");
    } finally {
      setBusy(false);
    }
  };

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    act(() => createPlatformStaff(form), "Staff member added. They must change the password at first sign-in.").then(() =>
      setForm({ name: "", email: "", role: "support", password: "" })
    );
  };

  return (
    <div className="space-y-4">
      <Card className="shadow-none">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Add platform staff</CardTitle>
          <CardDescription className="text-xs">
            Give each person their own account and the least-privileged role that fits their job.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={create} className="grid gap-3 md:grid-cols-5 items-end">
            <div className="space-y-1.5">
              <Label className="text-xs" htmlFor="s-name">Name</Label>
              <Input id="s-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-9 text-xs" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs" htmlFor="s-email">Email</Label>
              <Input id="s-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="h-9 text-xs" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs" htmlFor="s-role">Role</Label>
              <select
                id="s-role"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as PlatformRole })}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
              >
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs" htmlFor="s-pw">Temporary password</Label>
              <Input id="s-pw" type="password" required minLength={12} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="h-9 text-xs" />
            </div>
            <Button type="submit" disabled={busy} className="h-9 text-xs">Add staff</Button>
          </form>
          <p className="mt-2 text-[11px] text-muted-foreground">{ROLES.find((r) => r.value === form.role)?.help}</p>
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Platform staff ({staff.length})</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-muted-foreground text-left">
              <tr className="border-b border-border">
                <th className="py-2 pr-3 font-medium">Name</th>
                <th className="py-2 pr-3 font-medium">Role</th>
                <th className="py-2 pr-3 font-medium">Security</th>
                <th className="py-2 pr-3 font-medium">Last sign-in</th>
                <th className="py-2 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.id} className="border-b border-border/60">
                  <td className="py-2 pr-3">
                    <div className="font-medium">{s.name}</div>
                    <div className="text-muted-foreground">{s.email}</div>
                  </td>
                  <td className="py-2 pr-3">
                    <select
                      aria-label={`Role for ${s.email}`}
                      value={s.role}
                      disabled={busy}
                      onChange={(e) => act(() => updatePlatformStaff(s.id, { role: e.target.value as PlatformRole }), "Role updated")}
                      className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      {ROLES.map((r) => (
                        <option key={r.value} value={r.value}>{r.label}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2 pr-3 space-x-1">
                    <Badge variant="outline" className="text-[10px]">{s.mfaEnabled ? "MFA on" : "MFA off"}</Badge>
                    {!s.isActive && <Badge variant="outline" className="text-[10px]">Disabled</Badge>}
                    {s.lockedUntil && new Date(s.lockedUntil) > new Date() && (
                      <Badge variant="destructive" className="text-[10px]">Locked</Badge>
                    )}
                  </td>
                  <td className="py-2 pr-3 text-muted-foreground">
                    {s.lastLoginAt ? new Date(s.lastLoginAt).toLocaleString() : "Never"}
                  </td>
                  <td className="py-2 text-right space-x-1 whitespace-nowrap">
                    {s.lockedUntil && new Date(s.lockedUntil) > new Date() && (
                      <Button variant="outline" size="sm" className="h-7 text-[11px]" disabled={busy} onClick={() => act(() => updatePlatformStaff(s.id, { unlock: true }), "Unlocked")}>
                        Unlock
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-[11px]"
                      disabled={busy}
                      onClick={() => act(() => updatePlatformStaff(s.id, { isActive: !s.isActive }), s.isActive ? "Disabled" : "Enabled")}
                    >
                      {s.isActive ? "Disable" : "Enable"}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-[11px]"
                      disabled={busy}
                      onClick={() => {
                        if (confirm(`Remove ${s.email}? This cannot be undone.`)) act(() => removePlatformStaff(s.id), "Removed");
                      }}
                    >
                      Remove
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
