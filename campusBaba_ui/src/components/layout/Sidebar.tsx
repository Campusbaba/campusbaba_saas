"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslation } from "react-i18next";
import { GraduationCap } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarRail, useSidebar,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { PortalRole } from "@/config/navigation";
import { usePortalNav } from "@/components/shell/usePortalNav";

const ROLE_LABEL: Record<string, string> = {
  superadmin: "Owner",
  admin: "Administrator",
  teacher: "Teacher",
  parent: "Guardian",
  student: "Student",
};

export function initialsOf(name?: string | null) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "U";
}

/** Shared sidebar for all four portals: sectioned, permission-aware, collapsible to icons. */
export function PortalSidebar({ role }: { role: PortalRole }) {
  const pathname = usePathname();
  const { t } = useTranslation();
  const { isMobile, setOpenMobile } = useSidebar();
  const { user } = useAuth();
  const sections = usePortalNav(role);

  // longest matching href is the active one
  let activeHref = "";
  for (const s of sections)
    for (const i of s.items)
      if ((pathname === i.href || pathname.startsWith(i.href + "/")) && i.href.length > activeHref.length) activeHref = i.href;

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="px-3 pt-4 pb-3">
        <Link href={`/${role}/dashboard`} className="flex items-center gap-2.5 rounded-lg px-1 outline-none" onClick={() => isMobile && setOpenMobile(false)}>
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground shadow-sm">
            <GraduationCap className="size-5" />
          </span>
          <span className="min-w-0 group-data-[collapsible=icon]:hidden">
            <span className="block truncate text-[15px] font-semibold tracking-tight text-sidebar-accent-foreground">CampusBaba</span>
            <span className="block truncate text-[11px] text-sidebar-muted">{ROLE_LABEL[user?.role || role] || role} portal</span>
          </span>
        </Link>
      </SidebarHeader>

      <SidebarContent className="gap-0 px-1 pb-2">
        {sections.map((section) => (
          <SidebarGroup key={section.label} className="py-1.5">
            <SidebarGroupLabel className="h-7 px-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-sidebar-muted">
              {section.i18n ? t(section.i18n, section.label) : section.label}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                {section.items.map((item) => {
                  const active = item.href === activeHref;
                  const label = item.i18n ? t(item.i18n, item.label) : item.label;
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        asChild
                        isActive={active}
                        tooltip={label}
                        className={cn(
                          "relative h-9 rounded-lg px-2.5 text-[13px] font-medium text-sidebar-foreground transition-colors",
                          "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                          active &&
                            "bg-sidebar-primary text-sidebar-primary-foreground shadow-sm hover:bg-sidebar-primary hover:text-sidebar-primary-foreground data-[active=true]:bg-sidebar-primary data-[active=true]:text-sidebar-primary-foreground"
                        )}
                      >
                        <Link href={item.href} onClick={() => isMobile && setOpenMobile(false)} aria-current={active ? "page" : undefined}>
                          <item.icon className="size-[17px] shrink-0" />
                          <span className="truncate">{label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-3 group-data-[collapsible=icon]:p-2">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sidebar-accent text-[11px] font-semibold text-sidebar-accent-foreground">
            {initialsOf(user?.name || user?.email)}
          </span>
          <span className="min-w-0 group-data-[collapsible=icon]:hidden">
            <span className="block truncate text-[13px] font-medium text-sidebar-accent-foreground">{user?.name || user?.email || "…"}</span>
            <span className="block truncate text-[11px] text-sidebar-muted">{ROLE_LABEL[user?.role || role] || role}</span>
          </span>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
