"use client";
import { useMemo } from "react";
import { useGovernance } from "@/hooks/useGovernance";
import { useAuth } from "@/hooks/useAuth";
import { visibleNavigation, PortalRole } from "@/config/navigation";

/** Navigation for a portal, filtered by the signed-in user's permissions and the tenant's feature flags. */
export function usePortalNav(role: PortalRole) {
  const { role: userRole } = useAuth();
  const { config } = useGovernance(role === "admin");
  return useMemo(
    () =>
      visibleNavigation(role, {
        permissions: role === "admin" ? config?.myPermissions ?? null : null,
        flags: (config?.featureFlags as unknown as Record<string, boolean>) ?? null,
        isOwner: userRole === "superadmin",
      }),
    [role, config, userRole]
  );
}
