"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { useTranslation } from "react-i18next";
import { Bell, ChevronDown, ChevronRight, Crown, KeyRound, Loader2, LogOut, Palette, Search, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/useAuth";
import { useActiveNotices } from "@/hooks/useNotices";
import { SettingsPanel, SettingsTab } from "@/components/layout/SettingsPanel";
import { CommandPalette } from "@/components/shell/CommandPalette";
import { ThemeGallery } from "@/components/shell/ThemeGallery";
import { initialsOf } from "@/components/layout/Sidebar";
import { locate, portalOf } from "@/config/navigation";
import { cn } from "@/lib/utils";

interface HeaderProps {
  title: string;
  /** optional short line under the title on wide screens */
  description?: string;
  /** optional buttons shown at the right of the title */
  actions?: React.ReactNode;
  /** @deprecated the sidebar trigger is built in */
  onMenuClick?: () => void;
}

const PRIORITY_VARIANT: Record<string, "destructive" | "default" | "secondary"> = { high: "destructive", medium: "default", low: "secondary" };
const ROLE_LABEL: Record<string, string> = { superadmin: "Owner", admin: "Administrator", teacher: "Teacher", parent: "Guardian", student: "Student" };

export function Header({ title, description, actions }: HeaderProps) {
  const { t, i18n } = useTranslation();
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const isTeacher = user?.role === "teacher";
  const { notices, loading: noticesLoading } = useActiveNotices(isTeacher ? "teacher" : undefined);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("display");
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const openSettings = (tab: SettingsTab = "display") => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };
  const handleLogout = async () => {
    await signOut({ redirect: false });
    router.push("/login");
  };

  const userName = user?.name || user?.email || "User";
  const pageKey = title.toLowerCase().replace(/[^a-z0-9]/g, "");
  const translatedTitle = t(`common.pages.${pageKey}`, title);
  const { section } = locate(pathname);
  const home = `/${portalOf(pathname)}/dashboard`;
  const isBn = (i18n.language || "en").startsWith("bn");

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur-md supports-[backdrop-filter]:bg-background/70 sm:px-5 no-print">
        <SidebarTrigger className="-ml-1 size-8 shrink-0 text-muted-foreground hover:text-foreground" />
        <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden />

        <div className="flex min-w-0 flex-1 items-center gap-3">
          <nav aria-label="Breadcrumb" className="min-w-0">
            <ol className="flex min-w-0 items-center gap-1 text-sm">
              {section && pathname !== home && (
                <li className="hidden items-center gap-1 text-muted-foreground md:flex">
                  <Link href={home} className="hover:text-foreground">{section.label}</Link>
                  <ChevronRight className="size-3.5 opacity-60" />
                </li>
              )}
              <li className="min-w-0">
                <h1 className="truncate font-semibold text-foreground" aria-current="page">{translatedTitle}</h1>
              </li>
            </ol>
            {description && <p className="hidden truncate text-xs text-muted-foreground lg:block">{description}</p>}
          </nav>
          {actions && <div className="ml-auto hidden items-center gap-2 md:flex">{actions}</div>}
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="hidden h-8 items-center gap-2 rounded-lg border bg-card px-2.5 text-xs text-muted-foreground shadow-xs transition-colors hover:border-primary/40 hover:text-foreground md:flex lg:w-56 cursor-pointer"
            aria-label="Search pages and commands"
          >
            <Search className="size-3.5" />
            <span className="hidden lg:inline">Search…</span>
            <kbd className="ml-auto hidden rounded border bg-muted px-1.5 py-px text-[10px] font-medium lg:inline">Ctrl K</kbd>
          </button>
          <Button variant="ghost" size="icon" className="size-8 md:hidden" onClick={() => setPaletteOpen(true)} aria-label="Search">
            <Search className="size-4" />
          </Button>

          {/* Language */}
          <div className="hidden h-8 items-center rounded-lg border bg-card p-0.5 text-[11px] font-semibold sm:flex" role="group" aria-label="Language">
            {[
              { code: "en", label: "EN", active: !isBn },
              { code: "bn", label: "বাং", active: isBn },
            ].map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => i18n.changeLanguage(l.code)}
                aria-pressed={l.active}
                className={cn(
                  "h-full rounded-md px-2 transition-colors cursor-pointer",
                  l.active ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {l.label}
              </button>
            ))}
          </div>

          {/* Theme */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" className="size-8" aria-label="Change theme" title="Theme">
                <Palette className="size-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[22rem] p-3">
              <p className="mb-0.5 text-sm font-semibold">Theme</p>
              <p className="mb-3 text-xs text-muted-foreground">Saved on this device for your account.</p>
              <ThemeGallery compact />
            </PopoverContent>
          </Popover>

          {/* Notices */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" className="relative size-8" aria-label={`${t("header.notices")}${notices.length ? ` (${notices.length})` : ""}`}>
                <Bell className="size-4" />
                {notices.length > 0 && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-destructive ring-2 ring-background" />}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-0" align="end">
              <div className="flex items-center justify-between border-b px-4 py-3">
                <span className="text-sm font-semibold">{t("header.notices")}</span>
                {notices.length > 0 && <Badge variant="secondary" className="text-xs">{notices.length}</Badge>}
              </div>
              <div className="max-h-[26rem] divide-y overflow-y-auto">
                {noticesLoading ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> {t("header.loading")}
                  </div>
                ) : notices.length === 0 ? (
                  <div className="py-10 text-center">
                    <Bell className="mx-auto mb-2 size-6 text-muted-foreground/40" />
                    <p className="text-sm text-muted-foreground">{t("header.noNotices")}</p>
                  </div>
                ) : (
                  notices.map((notice) => {
                    const isOpen = expandedId === notice._id;
                    return (
                      <div key={notice._id} className="px-4 py-3">
                        <button type="button" onClick={() => setExpandedId((p) => (p === notice._id ? null : notice._id))} className="flex w-full items-start justify-between gap-2 text-left cursor-pointer">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-medium">{notice.title}</span>
                              <Badge variant={PRIORITY_VARIANT[notice.priority] ?? "secondary"} className="px-1.5 py-0 text-[10px]">{notice.priority}</Badge>
                            </div>
                            <span className="text-xs capitalize text-muted-foreground">
                              {notice.category}
                              {notice.publishDate ? ` · ${new Date(notice.publishDate).toLocaleDateString()}` : ""}
                            </span>
                          </div>
                          <ChevronDown className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
                        </button>
                        {isOpen && <p className="mt-2 whitespace-pre-wrap border-t pt-2 text-sm leading-relaxed">{notice.content}</p>}
                      </div>
                    );
                  })
                )}
              </div>
            </PopoverContent>
          </Popover>

          {/* Account */}
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" className="ml-1 flex items-center gap-2 rounded-full p-0.5 pr-1 transition-colors hover:bg-muted sm:pr-2 cursor-pointer" aria-label="Account menu">
                <span className="grid size-8 place-items-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
                  {isLoading ? "…" : initialsOf(userName)}
                </span>
                <span className="hidden max-w-[9rem] text-left leading-tight xl:block">
                  <span className="block truncate text-[13px] font-medium">{userName}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{ROLE_LABEL[user?.role || ""] || user?.role}</span>
                </span>
                <ChevronDown className="hidden size-3.5 text-muted-foreground xl:block" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-64 p-1.5" align="end">
              <div className="flex items-center gap-3 border-b px-2.5 pb-3 pt-2">
                <span className="grid size-9 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{initialsOf(userName)}</span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{userName}</p>
                  <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
                </div>
              </div>
              <div className="flex flex-col gap-0.5 pt-1.5">
                <Button variant="ghost" className="h-9 justify-start gap-2.5 text-sm font-normal" onClick={() => openSettings("display")}>
                  <Settings className="size-4" /> Display & preferences
                </Button>
                <Button variant="ghost" className="h-9 justify-start gap-2.5 text-sm font-normal" onClick={() => openSettings("credentials")}>
                  <KeyRound className="size-4" /> Login ID & password
                </Button>
                {(user?.role === "superadmin" || user?.role === "admin") && (
                  <Button variant="ghost" className="h-9 justify-start gap-2.5 text-sm font-normal" onClick={() => openSettings("admins")}>
                    <Crown className="size-4" /> Organisation admins
                  </Button>
                )}
                <div className="my-1 h-px bg-border" />
                <Button variant="ghost" className="h-9 justify-start gap-2.5 text-sm font-normal text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={handleLogout}>
                  <LogOut className="size-4" /> {t("header.logout")}
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </header>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      <SettingsPanel open={settingsOpen} onOpenChange={setSettingsOpen} defaultTab={settingsTab} />
    </>
  );
}
