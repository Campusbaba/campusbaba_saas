"use client";

import { useState } from "react";
import {
  Crown,
  Shield,
  UserPlus,
  KeyRound,
  Eye,
  EyeOff,
  Wand2,
  Trash2,
  Power,
  Check,
  X,
  Loader2,
  Mail,
  User,
  Phone,
  Briefcase,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { OrgAdminAccount, useOrgAdmins } from "@/hooks/useGovernance";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "@/lib/toast";

function generateStrongPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#!";
  let pw = "Cb@";
  for (let i = 0; i < 9; i++) {
    pw += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return pw;
}

export function OrgAdminsManager({ compact = false }: { compact?: boolean }) {
  const { user, role } = useAuth();
  const isSuperAdmin = role === "superadmin";
  const canView = role === "superadmin" || role === "admin";
  const {
    admins,
    canManageAdmins,
    loading,
    createAdmin,
    updateAdmin,
    deleteAdmin,
  } = useOrgAdmins(canView);

  const canManage = isSuperAdmin || canManageAdmins;

  // Add new admin form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [newForm, setNewForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    phone: "",
    position: "Administrator",
    role: "admin" as "admin" | "superadmin",
  });

  // Inline edit ID / Password state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showEditPass, setShowEditPass] = useState(false);
  const [editForm, setEditForm] = useState({
    email: "",
    password: "",
    firstName: "",
    lastName: "",
    position: "",
    role: "admin" as "admin" | "superadmin",
  });

  // Inline delete confirm state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createAdmin(newForm);
      toast.success(
        `${newForm.role === "superadmin" ? "Organization SuperAdmin" : "Admin"} account created`
      );
      setNewForm({
        firstName: "",
        lastName: "",
        email: "",
        password: "",
        phone: "",
        position: "Administrator",
        role: "admin",
      });
      setShowAddForm(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to create admin account");
    }
  };

  const startEdit = (adm: OrgAdminAccount) => {
    setEditingId(adm.id);
    setShowEditPass(false);
    setEditForm({
      email: adm.email,
      password: "",
      firstName: adm.firstName,
      lastName: adm.lastName,
      position: adm.position,
      role: adm.role,
    });
  };

  const handleSaveEdit = async (userId: string) => {
    try {
      await updateAdmin({
        userId,
        email: editForm.email,
        ...(editForm.password ? { password: editForm.password } : {}),
        firstName: editForm.firstName,
        lastName: editForm.lastName,
        position: editForm.position,
        role: editForm.role,
      });
      toast.success("Admin login ID & credentials updated");
      setEditingId(null);
    } catch (err: any) {
      toast.error(err?.message || "Failed to update admin");
    }
  };

  const handleToggleStatus = async (adm: OrgAdminAccount) => {
    try {
      await updateAdmin({ userId: adm.id, isActive: !adm.isActive });
      toast.success(
        `${adm.name} ${!adm.isActive ? "activated" : "suspended"}`
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to update status");
    }
  };

  const handleDelete = async (userId: string) => {
    try {
      await deleteAdmin(userId);
      toast.success("Admin account removed");
      setConfirmDeleteId(null);
    } catch (err: any) {
      toast.error(err?.message || "Failed to remove admin");
    }
  };

  if (!canView) return null;

  return (
    <div className="space-y-4">
      {/* Master Authority Banner */}
      <div
        className={`rounded-xl border p-3.5 ${
          canManage
            ? "border-amber-500/30 bg-amber-500/5"
            : "border-border bg-muted/40"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Crown className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-foreground">
                {canManage
                  ? "Organization SuperAdmin (Master Control)"
                  : "Organization Admins Directory"}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
                {canManage
                  ? "As Organization Master, you manage all admins, assign roles, and reset any admin's login ID or password anytime."
                  : "Admins are managed by the Organization SuperAdmin (Master). Contact your Org SuperAdmin to add or modify admin accounts."}
              </p>
            </div>
          </div>

          {canManage && (
            <Button
              type="button"
              size="sm"
              variant={showAddForm ? "outline" : "default"}
              onClick={() => setShowAddForm((v) => !v)}
              className="shrink-0 h-8 text-xs"
            >
              {showAddForm ? (
                <>
                  <X className="h-3.5 w-3.5 mr-1" /> Cancel
                </>
              ) : (
                <>
                  <UserPlus className="h-3.5 w-3.5 mr-1" /> Add Admin
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Add Admin Form */}
      {canManage && showAddForm && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-border bg-card p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold flex items-center gap-1.5">
              <UserPlus className="h-3.5 w-3.5 text-primary" />
              Create New Admin / Co-Master Account
            </h4>
          </div>

          <div className={`grid gap-3 ${compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 md:grid-cols-3"}`}>
            <div className="space-y-1">
              <Label className="text-[11px]">First Name *</Label>
              <Input
                required
                placeholder="e.g. Tariqul"
                value={newForm.firstName}
                onChange={(e) =>
                  setNewForm({ ...newForm, firstName: e.target.value })
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Last Name *</Label>
              <Input
                required
                placeholder="e.g. Islam"
                value={newForm.lastName}
                onChange={(e) =>
                  setNewForm({ ...newForm, lastName: e.target.value })
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Role *</Label>
              <Select
                value={newForm.role}
                onValueChange={(v) =>
                  setNewForm({
                    ...newForm,
                    role: v as "admin" | "superadmin",
                    position:
                      v === "superadmin"
                        ? "Organization SuperAdmin"
                        : "Administrator",
                  })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Organization Admin</SelectItem>
                  <SelectItem value="superadmin">
                    Organization SuperAdmin (Master)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px]">Login ID (Email) *</Label>
              <div className="relative">
                <Mail className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  required
                  type="email"
                  placeholder="admin2@school.edu.bd"
                  value={newForm.email}
                  onChange={(e) =>
                    setNewForm({ ...newForm, email: e.target.value })
                  }
                  className="h-8 text-xs pl-8"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label className="text-[11px]">Initial Password *</Label>
                <button
                  type="button"
                  onClick={() => {
                    setNewForm({ ...newForm, password: generateStrongPassword() });
                    setShowNewPass(true);
                  }}
                  className="text-[11px] text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Wand2 className="h-3 w-3" /> Generate
                </button>
              </div>
              <div className="relative">
                <Input
                  required
                  minLength={6}
                  type={showNewPass ? "text" : "password"}
                  placeholder="Min 6 characters"
                  value={newForm.password}
                  onChange={(e) =>
                    setNewForm({ ...newForm, password: e.target.value })
                  }
                  className="h-8 text-xs pr-8"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPass((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  {showNewPass ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px]">Phone / Designation</Label>
              <div className="grid grid-cols-2 gap-1.5">
                <Input
                  placeholder="+88017..."
                  value={newForm.phone}
                  onChange={(e) =>
                    setNewForm({ ...newForm, phone: e.target.value })
                  }
                  className="h-8 text-xs"
                />
                <Input
                  placeholder="Position"
                  value={newForm.position}
                  onChange={(e) =>
                    setNewForm({ ...newForm, position: e.target.value })
                  }
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowAddForm(false)}
              className="h-8 text-xs"
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={loading} className="h-8 text-xs">
              {loading && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
              Create Account
            </Button>
          </div>
        </form>
      )}

      {/* Admins & SuperAdmins List */}
      <div className="space-y-2.5">
        {loading && admins.length === 0 ? (
          <div className="flex items-center justify-center py-6 text-xs text-muted-foreground gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading organization admins...
          </div>
        ) : admins.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-6 border border-dashed rounded-lg">
            No organization admin accounts found.
          </p>
        ) : (
          admins.map((adm) => {
            const isEditing = editingId === adm.id;
            const isSelf = user?.id === adm.id || user?.email === adm.email;

            return (
              <div
                key={adm.id}
                className={`rounded-xl border p-3.5 transition-colors ${
                  adm.role === "superadmin"
                    ? "border-amber-500/30 bg-amber-500/[0.03]"
                    : "border-border bg-card"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-foreground truncate">
                        {adm.name}
                      </span>
                      <Badge
                        variant={adm.role === "superadmin" ? "default" : "secondary"}
                        className={`text-[10px] px-1.5 py-0 ${
                          adm.role === "superadmin"
                            ? "bg-amber-600 hover:bg-amber-600 text-white"
                            : ""
                        }`}
                      >
                        {adm.role === "superadmin" ? (
                          <span className="inline-flex items-center gap-1">
                            <Crown className="h-2.5 w-2.5" /> Master SuperAdmin
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Shield className="h-2.5 w-2.5" /> Admin
                          </span>
                        )}
                      </Badge>
                      <Badge
                        variant={adm.isActive ? "outline" : "destructive"}
                        className="text-[10px] px-1.5 py-0"
                      >
                        {adm.isActive ? "Active" : "Suspended"}
                      </Badge>
                      {isSelf && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          You
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                      <span className="font-mono text-foreground/80 flex items-center gap-1">
                        <Mail className="h-3 w-3" /> {adm.email}
                      </span>
                      {adm.position && (
                        <span className="flex items-center gap-1">
                          <Briefcase className="h-3 w-3" /> {adm.position}
                        </span>
                      )}
                      {adm.phone && (
                        <span className="flex items-center gap-1">
                          <Phone className="h-3 w-3" /> {adm.phone}
                        </span>
                      )}
                    </div>
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      <Button
                        type="button"
                        size="sm"
                        variant={isEditing ? "secondary" : "outline"}
                        onClick={() =>
                          isEditing ? setEditingId(null) : startEdit(adm)
                        }
                        className="h-7 px-2.5 text-[11px]"
                      >
                        <KeyRound className="h-3 w-3 mr-1" />
                        {isEditing ? "Close" : "Change ID / Pass"}
                      </Button>

                      {!isSelf && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleToggleStatus(adm)}
                            disabled={loading}
                            className="h-7 px-2 text-[11px]"
                            title={adm.isActive ? "Suspend Admin" : "Activate Admin"}
                          >
                            <Power className="h-3 w-3" />
                          </Button>

                          {confirmDeleteId === adm.id ? (
                            <div className="flex items-center gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                onClick={() => handleDelete(adm.id)}
                                disabled={loading}
                                className="h-7 px-2 text-[11px]"
                              >
                                <Check className="h-3 w-3 mr-0.5" /> Remove
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setConfirmDeleteId(null)}
                                className="h-7 px-1.5 text-[11px]"
                              >
                                <X className="h-3 w-3" />
                              </Button>
                            </div>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setConfirmDeleteId(adm.id)}
                              className="h-7 px-2 text-[11px] text-destructive hover:text-destructive hover:bg-destructive/10"
                              title="Remove Admin"
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Inline Easy ID / Password Editor */}
                {canManage && isEditing && (
                  <div className="mt-3 pt-3 border-t border-border space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <Label className="text-[11px]">Login ID (Email)</Label>
                        <Input
                          type="email"
                          value={editForm.email}
                          onChange={(e) =>
                            setEditForm({ ...editForm, email: e.target.value })
                          }
                          className="h-8 text-xs font-mono"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label className="text-[11px]">
                            New Password (leave blank to keep)
                          </Label>
                          <button
                            type="button"
                            onClick={() => {
                              setEditForm({
                                ...editForm,
                                password: generateStrongPassword(),
                              });
                              setShowEditPass(true);
                            }}
                            className="text-[11px] text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Wand2 className="h-3 w-3" /> Generate
                          </button>
                        </div>
                        <div className="relative">
                          <Input
                            type={showEditPass ? "text" : "password"}
                            placeholder="Enter new password..."
                            value={editForm.password}
                            onChange={(e) =>
                              setEditForm({ ...editForm, password: e.target.value })
                            }
                            className="h-8 text-xs pr-8"
                          />
                          <button
                            type="button"
                            onClick={() => setShowEditPass((s) => !s)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            {showEditPass ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px]">Name</Label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <Input
                            placeholder="First"
                            value={editForm.firstName}
                            onChange={(e) =>
                              setEditForm({
                                ...editForm,
                                firstName: e.target.value,
                              })
                            }
                            className="h-8 text-xs"
                          />
                          <Input
                            placeholder="Last"
                            value={editForm.lastName}
                            onChange={(e) =>
                              setEditForm({
                                ...editForm,
                                lastName: e.target.value,
                              })
                            }
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px]">Role & Title</Label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <Select
                            value={editForm.role}
                            onValueChange={(v) =>
                              setEditForm({
                                ...editForm,
                                role: v as "admin" | "superadmin",
                              })
                            }
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="admin">Admin</SelectItem>
                              <SelectItem value="superadmin">
                                Master SuperAdmin
                              </SelectItem>
                            </SelectContent>
                          </Select>
                          <Input
                            placeholder="Position"
                            value={editForm.position}
                            onChange={(e) =>
                              setEditForm({
                                ...editForm,
                                position: e.target.value,
                              })
                            }
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingId(null)}
                        className="h-7 text-xs"
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleSaveEdit(adm.id)}
                        disabled={loading}
                        className="h-7 text-xs"
                      >
                        {loading ? (
                          <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                        ) : (
                          <Check className="h-3 w-3 mr-1" />
                        )}
                        Save Credentials
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
