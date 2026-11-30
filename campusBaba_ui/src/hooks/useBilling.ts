"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/axios";

export interface MobileWalletInfo {
  id: string;
  provider: "bkash" | "nagad" | "rocket";
  number: string;
  accountType: "personal" | "merchant" | "agent";
  label?: string;
  qrImageDataUrl?: string;
  isActive: boolean;
}

export interface BankAccountInfo {
  id: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  branch?: string;
  routingNumber?: string;
  isActive: boolean;
}

export interface BillingPlanQuote {
  code: string;
  name: string;
  nameBn?: string;
  pricingModel: string;
  priceBdt: number;
  perStudentFeeBdt: number;
  maxStudents: number;
  maxTeachers: number;
  quote: Record<string, number>;
}

export interface TenantPaymentSubmission {
  id: string;
  tenantSlug: string;
  tenantName: string;
  planCode: string;
  months: number;
  amountBdt: number;
  expectedAmountBdt: number;
  method: string;
  methodLabel: string;
  trxId: string;
  senderNumber?: string;
  note?: string;
  status: "pending" | "approved" | "rejected";
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface BillingOverview {
  tenant: { name: string; subdomain: string };
  status: "trialing" | "active" | "past_due" | "suspended" | "inactive";
  isExpired: boolean;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  daysLeft: number | null;
  currentPlanCode: string;
  usage: {
    students: number;
    guardians: number;
    teachers: number;
    classes: number;
    admins: number;
  };
  plans: BillingPlanQuote[];
  paymentInfo: {
    wallets: MobileWalletInfo[];
    banks: BankAccountInfo[];
    instructions: string;
    supportPhone?: string;
    supportEmail?: string;
    trialDays: number;
  };
  payments: TenantPaymentSubmission[];
}

export function useBilling(enabled = true) {
  const queryClient = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery<BillingOverview>({
    queryKey: ["tenant-billing-overview"],
    queryFn: async () => {
      const res = await api.get("/billing/overview");
      return res.data.data;
    },
    enabled,
    staleTime: 15_000,
    retry: false,
  });

  const submitPayment = useMutation({
    mutationFn: async (payload: {
      planCode: string;
      months: number;
      amountBdt: number;
      method: string;
      trxId: string;
      senderNumber?: string;
      note?: string;
    }) => {
      const res = await api.post("/billing/payments", payload);
      return res.data.data as TenantPaymentSubmission;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tenant-billing-overview"] });
    },
  });

  return {
    overview: data,
    isLoading,
    error,
    refetch,
    submitPayment,
  };
}
