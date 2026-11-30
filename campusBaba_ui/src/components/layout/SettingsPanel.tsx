"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { useTranslation } from "react-i18next";
import { useSession } from "next-auth/react";
import Link from "next/link";
import {
  Settings,
  Type,
  Sun,
  Moon,
  Monitor,
  KeyRound,
  Sliders,
  Crown,
  ShieldCheck,
  Eye,
  EyeOff,
  Wand2,
  RotateCcw,
  Save,
  Loader2,
  Minus,
  Plus,
  ExternalLink,
  Bell,
  Globe,
  Sparkles,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  usePreferences,
  UiDensity,
  UiFontFamily,
  NumberFormatMode,
} from "@/components/providers/PreferencesProvider";
import { OrgAdminsManager } from "@/components/layout/OrgAdminsManager";
import { useAuth } from "@/hooks/useAuth";
import api from "@/lib/axios";
import { toast } from "@/lib/toast";

export type SettingsTab = "display" | "credentials" | "preferences" | "admins";

interface SettingsPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTab?: SettingsTab;
}

const FONT_PRESETS = [
  { label: "Small", size: 14 },
  { label: "Default", size: 16 },
  { label: "Large", size: 18 },
  { label: "XL", size: 20 },
];

function generatePassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#!";
  let pw = "Cb@";
  for (let i = 0; i < 9; i++) {
    pw += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return pw;
}

export function SettingsPanel({
  open,
  onOpenChange,
  defaultTab = "display",
}: SettingsPanelProps) {
  const { theme, setTheme } = useTheme();
  const { i18n } = useTranslation();
  const { prefs, updatePrefs, resetPrefs } = usePreferences();
  const { user, role } = useAuth();
  const { update: updateSession } = useSession();

  const [activeTab, setActiveTab] = useState<SettingsTab>(defaultTab);

  useEffect(() => {
    if (open) {
      setActiveTab(defaultTab);
    }
  }, [open, defaultTab]);

  // Credentials / Easy ID & Pass change form
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [savingCreds, setSavingCreds] = useState(false);

  useEffect(() => {
    if (open && user) {
      setNewEmail(user.email || "");
      setFirstName(user.profile?.firstName || user.name?.split(" ")[0] || "");
      setLastName(
        user.profile?.lastName || user.name?.split(" ").slice(1).join(" ") || ""
      );
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    }
  }, [open, user]);

  const isOrgLeader = role === "superadmin" || role === "admin";
  const currentLang = i18n.language || "en";

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword && newPassword !== confirmPassword) {
      toast.error("New password and confirmation do not match");
      return;
    }
    if (newPassword && newPassword.length < 6) {
      toast.error("New password must be at least 6 characters");
      return;
    }
    setSavingCreds(true);
    try {
      const res = await api.put("/auth/credentials", {
        currentPassword: currentPassword || undefined,
        newEmail: newEmail.trim(),
        ...(newPassword ? { newPassword } : {}),
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim() || undefined,
      });

      const updatedUser = res.data?.data?.user;
      const nextToken = res.data?.data?.token;
      const nextName = updatedUser?.profile
        ? `${updatedUser.profile.firstName} ${updatedUser.profile.lastName}`.trim()
        : `${firstName} ${lastName}`.trim();

      await updateSession({
        email: updatedUser?.email || newEmail.trim(),
        name: nextName || user?.name,
        accessToken: nextToken || user?.accessToken,
        profile: updatedUser?.profile || user?.profile,
      });

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Login ID & credentials updated successfully!");
    } catch (err: any) {
      toast.error(err?.message || "Failed to update credentials");
    } finally {
      setSavingCreds(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-xl p-0 flex flex-col gap-0 overflow-hidden"
      >
        {/* Header */}
        <SheetHeader className="px-5 py-4 border-b border-border bg-muted/30 shrink-0">
          <div className="flex items-center justify-between pr-8">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                <Settings className="h-4.5 w-4.5" />
              </div>
              <div>
                <SheetTitle className="text-base font-semibold">
                  Panel Settings &amp; Controls
                </SheetTitle>
                <SheetDescription className="text-xs">
                  Display, font size, ID &amp; password, and{" "}
                  {isOrgLeader ? "admin controls" : "workspace preferences"}
                </SheetDescription>
              </div>
            </div>
            {role && (
              <Badge
                variant={role === "superadmin" ? "default" : "secondary"}
                className={`text-[10px] capitalize ${
                  role === "superadmin" ? "bg-amber-600 text-white" : ""
                }`}
              >
                {role === "superadmin" ? "Org Master" : role}
              </Badge>
            )}
          </div>
        </SheetHeader>

        {/* Tabs Body */}
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as SettingsTab)}
          className="flex-1 flex flex-col min-h-0"
        >
          <div className="px-5 pt-3 pb-2 border-b border-border bg-background shrink-0">
            <TabsList className="w-full grid grid-cols-3 h-9" style={isOrgLeader ? { gridTemplateColumns: "repeat(4, minmax(0, 1fr))" } : undefined}>
              <TabsTrigger value="display" className="text-xs gap-1.5">
                <Type className="h-3.5 w-3.5" />
                <span>Display</span>
              </TabsTrigger>
              <TabsTrigger value="credentials" className="text-xs gap-1.5">
                <KeyRound className="h-3.5 w-3.5" />
                <span>ID &amp; Pass</span>
              </TabsTrigger>
              <TabsTrigger value="preferences" className="text-xs gap-1.5">
                <Sliders className="h-3.5 w-3.5" />
                <span>Workspace</span>
              </TabsTrigger>
              {isOrgLeader && (
                <TabsTrigger value="admins" className="text-xs gap-1.5">
                  <Crown className="h-3.5 w-3.5" />
                  <span>Admins</span>
                </TabsTrigger>
              )}
            </TabsList>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4">
            {/* ─── TAB 1: DISPLAY, FONT SIZE & THEME ─── */}
            <TabsContent value="display" className="mt-0 space-y-5">
              {/* Font Size Control */}
              <div className="rounded-xl border border-border p-4 space-y-3 bg-card">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold flex items-center gap-1.5">
                      <Type className="h-3.5 w-3.5 text-primary" />
                      Font Size
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Adjust text scale across all tables, forms, and menus
                    </p>
                  </div>
                  <Badge variant="outline" className="font-mono text-xs">
                    {prefs.fontSize}px
                  </Badge>
                </div>

                <div className="flex items-center gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    onClick={() =>
                      updatePrefs({ fontSize: Math.max(12, prefs.fontSize - 1) })
                    }
                    aria-label="Decrease font size"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </Button>
                  <input
                    type="range"
                    min={12}
                    max={22}
                    step={1}
                    value={prefs.fontSize}
                    onChange={(e) =>
                      updatePrefs({ fontSize: Number(e.target.value) })
                    }
                    className="flex-1 accent-primary cursor-pointer"
                    aria-label="Font size slider"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    onClick={() =>
                      updatePrefs({ fontSize: Math.min(22, prefs.fontSize + 1) })
                    }
                    aria-label="Increase font size"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {FONT_PRESETS.map((p) => (
                    <Button
                      key={p.size}
                      type="button"
                      size="sm"
                      variant={prefs.fontSize === p.size ? "default" : "outline"}
                      onClick={() => updatePrefs({ fontSize: p.size })}
                      className="h-7 text-[11px]"
                    >
                      {p.label} ({p.size})
                    </Button>
                  ))}
                </div>

                <div className="rounded-lg bg-muted/50 border border-border/60 p-2.5 text-xs text-muted-foreground">
                  Live preview: <span className="text-foreground font-medium">CampusBaba Organization Portal — ৳12,500.00</span>
                </div>
              </div>

              {/* Theme Mode */}
              <div className="rounded-xl border border-border p-4 space-y-3 bg-card">
                <div>
                  <p className="text-xs font-semibold">Color Theme</p>
                  <p className="text-[11px] text-muted-foreground">
                    Switch between Light, Dark, or match your device
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { value: "light", label: "Light", icon: Sun },
                    { value: "dark", label: "Dark", icon: Moon },
                    { value: "system", label: "System", icon: Monitor },
                  ].map(({ value, label, icon: Icon }) => (
                    <Button
                      key={value}
                      type="button"
                      size="sm"
                      variant={theme === value ? "default" : "outline"}
                      onClick={() => setTheme(value)}
                      className="h-9 text-xs justify-center"
                    >
                      <Icon className="h-3.5 w-3.5 mr-1.5" />
                      {label}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Layout Density & Font Family */}
              <div className="rounded-xl border border-border p-4 space-y-3 bg-card">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Interface Density</Label>
                    <Select
                      value={prefs.density}
                      onValueChange={(v) =>
                        updatePrefs({ density: v as UiDensity })
                      }
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="compact">Compact (More rows)</SelectItem>
                        <SelectItem value="comfortable">Comfortable (Default)</SelectItem>
                        <SelectItem value="spacious">Spacious (Relaxed)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Typography Style</Label>
                    <Select
                      value={prefs.fontFamily}
                      onValueChange={(v) =>
                        updatePrefs({ fontFamily: v as UiFontFamily })
                      }
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="sans">Geist Modern Sans</SelectItem>
                        <SelectItem value="system">System Clean UI</SelectItem>
                        <SelectItem value="mono">Monospace Tabular</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Language Selector */}
                <div className="space-y-1.5 pt-1">
                  <Label className="text-xs flex items-center gap-1.5">
                    <Globe className="h-3.5 w-3.5 text-muted-foreground" />
                    Portal Language
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={!currentLang.startsWith("bn") ? "default" : "outline"}
                      onClick={() => i18n.changeLanguage("en")}
                      className="h-8 text-xs"
                    >
                      English (EN)
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={currentLang.startsWith("bn") ? "default" : "outline"}
                      onClick={() => i18n.changeLanguage("bn")}
                      className="h-8 text-xs"
                    >
                      বাংলা (Bangla)
                    </Button>
                  </div>
                </div>
              </div>

              {/* Accessibility Toggles */}
              <div className="rounded-xl border border-border p-4 space-y-3 bg-card">
                <p className="text-xs font-semibold">Accessibility</p>
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium">Reduce Animations &amp; Motion</p>
                    <p className="text-[11px] text-muted-foreground">
                      Minimize transitions for faster, calmer navigation
                    </p>
                  </div>
                  <Checkbox
                    checked={prefs.reducedMotion}
                    onCheckedChange={(v) =>
                      updatePrefs({ reducedMotion: Boolean(v) })
                    }
                  />
                </label>

                <Separator />

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium">High-Contrast Borders</p>
                    <p className="text-[11px] text-muted-foreground">
                      Sharpen table gridlines and input borders
                    </p>
                  </div>
                  <Checkbox
                    checked={prefs.highContrast}
                    onCheckedChange={(v) =>
                      updatePrefs({ highContrast: Boolean(v) })
                    }
                  />
                </label>
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    resetPrefs();
                    setTheme("light");
                    toast.success("Display settings reset to defaults");
                  }}
                  className="h-8 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                  Reset Display Defaults
                </Button>
              </div>
            </TabsContent>

            {/* ─── TAB 2: EASY ID & PASSWORD CHANGE ─── */}
            <TabsContent value="credentials" className="mt-0 space-y-4">
              <div className="rounded-xl border border-border bg-muted/30 p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">
                    {user?.name || "Signed-in Account"}
                  </p>
                  <p className="text-[11px] font-mono text-muted-foreground truncate">
                    Current ID: {user?.email || "—"}
                  </p>
                </div>
                <Badge variant="outline" className="capitalize text-[11px] shrink-0">
                  {role === "superadmin" ? "Org Master" : role || "User"}
                </Badge>
              </div>

              <form
                onSubmit={handleSaveCredentials}
                className="rounded-xl border border-border p-4 space-y-3.5 bg-card"
              >
                <div>
                  <p className="text-xs font-semibold flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-primary" />
                    Change Login ID &amp; Password
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Update your login email (ID) or password without losing your active session.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[11px]">First Name</Label>
                    <Input
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="First name"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Last Name</Label>
                    <Input
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Last name"
                      className="h-8 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px]">Login ID (Email Address) *</Label>
                  <Input
                    required
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="your.id@school.edu.bd"
                    className="h-8 text-xs font-mono"
                  />
                </div>

                <Separator />

                <div className="space-y-1">
                  <Label className="text-[11px]">
                    Current Password (required when changing ID or password)
                  </Label>
                  <div className="relative">
                    <Input
                      type={showCurrentPw ? "text" : "password"}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                      className="h-8 text-xs pr-8"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPw((s) => !s)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {showCurrentPw ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px]">
                      New Password (leave blank to keep current)
                    </Label>
                    <button
                      type="button"
                      onClick={() => {
                        const pw = generatePassword();
                        setNewPassword(pw);
                        setConfirmPassword(pw);
                        setShowNewPw(true);
                      }}
                      className="text-[11px] text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Wand2 className="h-3 w-3" /> Generate
                    </button>
                  </div>
                  <div className="relative">
                    <Input
                      type={showNewPw ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="h-8 text-xs pr-8"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw((s) => !s)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {showNewPw ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {newPassword && (
                  <div className="space-y-1">
                    <Label className="text-[11px]">Confirm New Password</Label>
                    <Input
                      type={showNewPw ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="h-8 text-xs"
                    />
                  </div>
                )}

                <div className="pt-1 flex justify-end">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={savingCreds}
                    className="h-8 text-xs"
                  >
                    {savingCreds ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    Update ID &amp; Password
                  </Button>
                </div>
              </form>
            </TabsContent>

            {/* ─── TAB 3: WORKSPACE & REGIONAL PREFERENCES ─── */}
            <TabsContent value="preferences" className="mt-0 space-y-4">
              <div className="rounded-xl border border-border p-4 space-y-3 bg-card">
                <p className="text-xs font-semibold flex items-center gap-1.5">
                  <Bell className="h-3.5 w-3.5 text-primary" />
                  Notifications &amp; Alerts
                </p>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium">Notice Popup Alerts</p>
                    <p className="text-[11px] text-muted-foreground">
                      Highlight urgent campus notices in header bell
                    </p>
                  </div>
                  <Checkbox
                    checked={prefs.showNoticePopups}
                    onCheckedChange={(v) =>
                      updatePrefs({ showNoticePopups: Boolean(v) })
                    }
                  />
                </label>

                <Separator />

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium">Notification Sound Effects</p>
                    <p className="text-[11px] text-muted-foreground">
                      Play subtle chime on new notices or payment approvals
                    </p>
                  </div>
                  <Checkbox
                    checked={prefs.notifySounds}
                    onCheckedChange={(v) =>
                      updatePrefs({ notifySounds: Boolean(v) })
                    }
                  />
                </label>
              </div>

              <div className="rounded-xl border border-border p-4 space-y-3 bg-card">
                <p className="text-xs font-semibold flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Regional, Currency &amp; Table Defaults
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-[11px]">Currency Number Format</Label>
                    <Select
                      value={prefs.numberFormat}
                      onValueChange={(v) =>
                        updatePrefs({ numberFormat: v as NumberFormatMode })
                      }
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="bd_lakh">BD Lakh/Crore (৳12,34,567)</SelectItem>
                        <SelectItem value="standard">International (৳1,234,567)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[11px]">Default Rows Per Page</Label>
                    <Select
                      value={String(prefs.tablePageSize)}
                      onValueChange={(v) =>
                        updatePrefs({
                          tablePageSize: Number(v) as 10 | 20 | 50 | 100,
                        })
                      }
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="10">10 rows</SelectItem>
                        <SelectItem value="20">20 rows (Default)</SelectItem>
                        <SelectItem value="50">50 rows</SelectItem>
                        <SelectItem value="100">100 rows</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <Separator />

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium">Use Bangla Numerals (১২৩৪)</p>
                    <p className="text-[11px] text-muted-foreground">
                      Display numbers and dates in Bengali script where supported
                    </p>
                  </div>
                  <Checkbox
                    checked={prefs.banglaDigits}
                    onCheckedChange={(v) =>
                      updatePrefs({ banglaDigits: Boolean(v) })
                    }
                  />
                </label>
              </div>
            </TabsContent>

            {/* ─── TAB 4: ORGANIZATION SUPERADMIN & ADMIN MANAGEMENT ─── */}
            {isOrgLeader && (
              <TabsContent value="admins" className="mt-0 space-y-4">
                <OrgAdminsManager compact />

                <div className="pt-2 border-t border-border">
                  <Link
                    href="/admin/settings"
                    onClick={() => onOpenChange(false)}
                    className="flex items-center justify-between p-3 rounded-xl border border-border bg-muted/30 hover:bg-muted/60 transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <ShieldCheck className="h-4 w-4 text-primary" />
                      <div>
                        <p className="text-xs font-semibold">
                          Open Institution Control Center
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          RBAC Permissions, Campus Modules, 5.00 GPA &amp; Gateways
                        </p>
                      </div>
                    </div>
                    <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
                  </Link>
                </div>
              </TabsContent>
            )}
          </div>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
