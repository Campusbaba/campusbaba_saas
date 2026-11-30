"use client";
import { Bell, LogOut, ChevronDown, Loader2, User, Settings, KeyRound, Crown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/useAuth";
import { useActiveNotices } from "@/hooks/useNotices";
import { signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsPanel, SettingsTab } from "@/components/layout/SettingsPanel";

interface HeaderProps {
    title: string;
    onMenuClick?: () => void;
}

const priorityColor: Record<string, string> = {
    high: "destructive",
    medium: "default",
    low: "secondary",
};

export function Header({ title, onMenuClick }: HeaderProps) {
    const { t, i18n } = useTranslation();
    const { user, isLoading } = useAuth();
    const router = useRouter();

    const isTeacher = user?.role === "teacher";
    const { notices, loading: noticesLoading } = useActiveNotices(isTeacher ? "teacher" : undefined);
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [settingsTab, setSettingsTab] = useState<SettingsTab>("display");

    const openSettings = (tab: SettingsTab = "display") => {
        setSettingsTab(tab);
        setSettingsOpen(true);
    };

    const userName = user?.name || user?.email || "User";
    const userRole =
        user?.role === "superadmin"
            ? "Org Master (SuperAdmin)"
            : user?.role
            ? user.role.charAt(0).toUpperCase() + user.role.slice(1)
            : "";

    const currentLang = i18n.language || "en";

    const pageKey = title.toLowerCase().replace(/[^a-z0-9]/g, "");
    const translatedTitle = t(`common.pages.${pageKey}`, title);

    const handleLogout = async () => {
        await signOut({ redirect: false });
        router.push("/login");
    };

    const toggle = (id: string) => setExpandedId(prev => (prev === id ? null : id));

    return (
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 sm:gap-3 h-14 px-3 sm:px-5 bg-muted backdrop-blur-md border-b border-border shadow-sm overflow-hidden">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 overflow-hidden">
                <SidebarTrigger className="-ml-1 shrink-0" />
                <h1 className="text-sm font-semibold text-foreground truncate min-w-0">{translatedTitle}</h1>
            </div>

            <div className="flex items-center gap-1 sm:gap-3 shrink-0">
                {/* ── Language Switcher ── */}
                <div className="relative flex items-center h-7 p-0.5 rounded-md border border-border bg-background text-[10px] sm:text-[11px] font-semibold select-none shrink-0">
                    <span
                        className={`absolute top-0.5 bottom-0.5 w-[calc(50%-2px)] rounded-sm bg-sidebar shadow-sm transition-transform duration-200 ease-out ${currentLang.startsWith("bn") ? "translate-x-full" : "translate-x-0"}`}
                        style={{ left: "2px" }}
                        aria-hidden
                    />
                    <button
                        onClick={() => i18n.changeLanguage("en")}
                        className={`relative z-10 px-1.5 sm:px-2.5 h-full rounded-sm cursor-pointer transition-colors ${!currentLang.startsWith("bn") ? "text-accent" : "text-muted-foreground hover:text-foreground"}`}
                        aria-label="Switch to English"
                        aria-pressed={!currentLang.startsWith("bn")}
                    >
                        EN
                    </button>
                    <button
                        onClick={() => i18n.changeLanguage("bn")}
                        className={`relative z-10 px-1.5 sm:px-2.5 h-full rounded-sm cursor-pointer transition-colors ${currentLang.startsWith("bn") ? "text-accent" : "text-muted-foreground hover:text-foreground"}`}
                        aria-label="Switch to Bengali"
                        aria-pressed={currentLang.startsWith("bn")}
                    >
                        বাং
                    </button>
                </div>

                {/* ── Bell / Notices ── */}
                <Popover>
                    <PopoverTrigger asChild>
                        <Button variant="ghost" size="icon" className="relative">
                            <Bell size={17} />
                            {notices.length > 0 && (
                                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-destructive" />
                            )}
                        </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-80 p-0" align="end">
                        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                            <span className="text-sm font-semibold">{t("header.notices")}</span>
                            {notices.length > 0 && (
                                <Badge variant="secondary" className="text-xs">{notices.length}</Badge>
                            )}
                        </div>

                        <div className="max-h-105 overflow-y-auto divide-y divide-border">
                            {noticesLoading ? (
                                <div className="flex items-center justify-center py-8 gap-2 text-sm text-muted-foreground">
                                    <Loader2 size={15} className="animate-spin" /> {t("header.loading")}
                                </div>
                            ) : notices.length === 0 ? (
                                <p className="py-8 text-center text-sm text-muted-foreground">
                                    {t("header.noNotices")}
                                </p>
                            ) : (
                                notices.map(notice => {
                                    const isOpen = expandedId === notice._id;
                                    return (
                                        <div key={notice._id} className="px-4 py-3">
                                            <button
                                                onClick={() => toggle(notice._id)}
                                                className="flex w-full items-start justify-between gap-2 text-left group"
                                            >
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="text-sm font-medium text-foreground truncate">
                                                            {notice.title}
                                                        </span>
                                                        <Badge
                                                            variant={priorityColor[notice.priority] as "destructive" | "default" | "secondary" ?? "secondary"}
                                                            className="text-[10px] px-1.5 py-0 shrink-0"
                                                        >
                                                            {notice.priority}
                                                        </Badge>
                                                    </div>
                                                    <span className="text-xs text-muted-foreground capitalize">
                                                        {notice.category}
                                                        {notice.publishDate
                                                            ? ` · ${new Date(notice.publishDate).toLocaleDateString()}`
                                                            : ""}
                                                    </span>
                                                </div>
                                                <ChevronDown
                                                    size={15}
                                                    className={`shrink-0 mt-0.5 text-muted-foreground transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
                                                />
                                            </button>

                                            {isOpen && (
                                                <p className="mt-2 text-sm text-foreground whitespace-pre-wrap leading-relaxed border-t border-border pt-2">
                                                    {notice.content}
                                                </p>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </PopoverContent>
                </Popover>

                {/* ── User / Logout ── */}
                <Popover>
                    <PopoverTrigger asChild>
                        <button className="flex items-center gap-2 hover:opacity-80 transition-opacity cursor-pointer">
                            {!isLoading && (
                                <>
                                    <div className="sm:hidden flex items-center justify-center h-8 w-8 rounded-full bg-border">
                                        <User size={16} className="text-muted-foreground" />
                                    </div>
                                    <div className="hidden sm:flex flex-col text-left">
                                        <span className="text-sm font-medium text-foreground leading-tight">
                                            {userName}
                                        </span>
                                        {userRole && (
                                            <span className="text-xs text-muted-foreground leading-tight">
                                                {userRole}
                                            </span>
                                        )}
                                    </div>
                                </>
                            )}
                        </button>
                    </PopoverTrigger>
                    <PopoverContent className="w-60 p-2" align="end">
                        <div className="flex flex-col gap-1">
                            <div className="px-3 py-2 border-b border-border">
                                <p className="text-sm font-medium text-foreground">{userName}</p>
                                <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
                            </div>
                            <Button
                                variant="ghost"
                                className="w-full justify-start text-sm gap-2"
                                onClick={() => openSettings("credentials")}
                            >
                                <KeyRound size={15} />
                                Change ID &amp; Password
                            </Button>
                            {(user?.role === "superadmin" || user?.role === "admin") && (
                                <Button
                                    variant="ghost"
                                    className="w-full justify-start text-sm gap-2"
                                    onClick={() => openSettings("admins")}
                                >
                                    <Crown size={15} />
                                    Manage Org Admins
                                </Button>
                            )}
                            <Button
                                variant="ghost"
                                className="w-full justify-start text-sm gap-2"
                                onClick={() => openSettings("display")}
                            >
                                <Settings size={15} />
                                Display &amp; Font Size
                            </Button>
                            <Button
                                variant="ghost"
                                className="w-full justify-start text-sm gap-2 text-destructive hover:text-destructive hover:bg-destructive/10"
                                onClick={handleLogout}
                            >
                                <LogOut size={16} />
                                {t("header.logout")}
                            </Button>
                        </div>
                    </PopoverContent>
                </Popover>

                {/* ── Top-Right Corner Settings Button ── */}
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openSettings("display")}
                    className="h-8 px-2 sm:px-2.5 gap-1.5 text-xs font-medium shrink-0 cursor-pointer"
                    aria-label={t("header.settings", "Settings")}
                    title={t("header.settings", "Settings")}
                >
                    <Settings size={15} />
                    <span className="hidden md:inline">{t("header.settings", "Settings")}</span>
                </Button>
            </div>

            <SettingsPanel
                open={settingsOpen}
                onOpenChange={setSettingsOpen}
                defaultTab={settingsTab}
            />
        </header>
    );
}
