"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/axios";

export interface TenantGovernanceConfig {
  tenantId: string;
  myRole: string;
  myPermissions: string[];
  featureFlags: {
    library: boolean;
    transport: boolean;
    hostel: boolean;
    sms: boolean;
    onlinePayments: boolean;
    coachingBatches: boolean;
    gpa5Grading: boolean;
    madrasaTrack: boolean;
  };
  /** Admin-only fields: present only for users holding users:manage. */
  rolePermissions?: Record<string, string[]>;
  securitySettings?: {
    allowQrSelfRegistration: boolean;
    requireAccountantTrxVerification: boolean;
    autoActivateStudentOnPayment: boolean;
    ipAllowlist: string[];
  };
  gradingScheme: {
    name: string;
    maxGpa: number;
    enableFourthSubjectBonus: boolean;
    fourthSubjectDeduction: number;
    failIfAnyMandatoryFailed: boolean;
    gradeBands: Array<{
      minPercentage?: number;
      maxPercentage?: number;
      letterGrade?: string;
      gradePoint?: number;
      minPct?: number;
      maxPct?: number;
      letter?: string;
      gp?: number;
    }>;
  };
  permissionCatalog?: Array<{
    code: string;
    module: string;
  }>;
}

export function useGovernance(autoFetch = true) {
  const queryClient = useQueryClient();

  const configQuery = useQuery({
    queryKey: ["tenant-governance"],
    queryFn: async () => {
      const res = await api.get("/governance/my-config");
      return res.data.data as TenantGovernanceConfig;
    },
    enabled: autoFetch,
    retry: 1,
  });

  const updateConfigMutation = useMutation({
    mutationFn: async (payload: Partial<TenantGovernanceConfig>) => {
      const res = await api.put("/governance/config", payload);
      return res.data.data as TenantGovernanceConfig;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tenant-governance"] });
    },
  });

  const saveCredentialsMutation = useMutation({
    mutationFn: async (payload: {
      capability: "sms" | "payment";
      providerCode: string;
      secrets: Record<string, unknown>;
    }) => {
      const res = await api.post("/governance/provider-credentials", payload);
      return res.data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tenant-governance"] });
    },
  });

  return {
    config: configQuery.data || null,
    loading:
      configQuery.isPending ||
      updateConfigMutation.isPending ||
      saveCredentialsMutation.isPending,
    error: configQuery.error ? configQuery.error.message : null,
    refetch: configQuery.refetch,
    updateConfig: updateConfigMutation.mutateAsync,
    saveCredentials: saveCredentialsMutation.mutateAsync,
  };
}

export interface OrgAdminAccount {
  id: string;
  email: string;
  role: "superadmin" | "admin";
  isActive: boolean;
  referenceId: string;
  employeeId: string;
  firstName: string;
  lastName: string;
  name: string;
  position: string;
  department: string;
  phone: string;
  lastLogin: string | null;
  createdAt: string | null;
}

export function useOrgAdmins(enabled = true) {
  const queryClient = useQueryClient();

  const adminsQuery = useQuery({
    queryKey: ["org-admins"],
    queryFn: async () => {
      const res = await api.get("/governance/admins");
      return res.data.data as {
        admins: OrgAdminAccount[];
        canManageAdmins: boolean;
      };
    },
    enabled,
    retry: 1,
  });

  const createAdminMutation = useMutation({
    mutationFn: async (payload: {
      firstName: string;
      lastName: string;
      email: string;
      password: string;
      role?: "superadmin" | "admin";
      phone?: string;
      position?: string;
      department?: string;
    }) => {
      const res = await api.post("/governance/admins", payload);
      return res.data.data as OrgAdminAccount;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["org-admins"] });
    },
  });

  const updateAdminMutation = useMutation({
    mutationFn: async ({
      userId,
      ...payload
    }: {
      userId: string;
      email?: string;
      password?: string;
      firstName?: string;
      lastName?: string;
      phone?: string;
      position?: string;
      role?: "superadmin" | "admin";
      isActive?: boolean;
    }) => {
      const res = await api.put(`/governance/admins/${userId}`, payload);
      return res.data.data as OrgAdminAccount;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["org-admins"] });
    },
  });

  const deleteAdminMutation = useMutation({
    mutationFn: async (userId: string) => {
      const res = await api.delete(`/governance/admins/${userId}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["org-admins"] });
    },
  });

  return {
    admins: adminsQuery.data?.admins || [],
    canManageAdmins: adminsQuery.data?.canManageAdmins ?? false,
    loading:
      adminsQuery.isPending ||
      createAdminMutation.isPending ||
      updateAdminMutation.isPending ||
      deleteAdminMutation.isPending,
    refetch: adminsQuery.refetch,
    createAdmin: createAdminMutation.mutateAsync,
    updateAdmin: updateAdminMutation.mutateAsync,
    deleteAdmin: deleteAdminMutation.mutateAsync,
  };
}
