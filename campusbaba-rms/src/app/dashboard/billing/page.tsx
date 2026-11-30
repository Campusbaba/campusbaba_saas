"use client";

import { useEffect, useState } from "react";
import {
  CreditCard,
  TrendingUp,
  DollarSign,
  Layers,
  Users,
  QrCode,
  Landmark,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  XCircle,
  Clock,
  Upload,
  ShieldAlert,
  RotateCcw,
} from "lucide-react";
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/stat-card";
import { ChartCard } from "@/components/chart-card";
import {
  getDashboardStats,
  getPlans,
  upsertPlan,
  getBillingSettings,
  updateBillingSettings,
  getBillingPayments,
  approveBillingPayment,
  rejectBillingPayment,
  getOrganizations,
  controlOrganizationTrial,
} from "@/lib/api";
import { toast } from "sonner";

const MONO_PALETTE = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

interface WalletConfig {
  id: string;
  provider: "bkash" | "nagad" | "rocket";
  number: string;
  accountType: "personal" | "merchant" | "agent";
  label?: string;
  qrImageDataUrl?: string;
  isActive: boolean;
}

interface BankConfig {
  id: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  branch?: string;
  routingNumber?: string;
  isActive: boolean;
}

export default function BillingPage() {
  const [biStats, setBiStats] = useState<any>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [orgs, setOrgs] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // bKash, QR & Bank Settings State
  const [wallets, setWallets] = useState<WalletConfig[]>([]);
  const [banks, setBanks] = useState<BankConfig[]>([]);
  const [instructions, setInstructions] = useState("");
  const [trialDays, setTrialDays] = useState(7);
  const [supportPhone, setSupportPhone] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  // Payment queue filter
  const [paymentFilter, setPaymentFilter] = useState<
    "all" | "pending" | "approved" | "rejected"
  >("all");
  const [processingPaymentId, setProcessingPaymentId] = useState<string | null>(
    null
  );

  // SaaS Plan editor state
  const [planForm, setPlanForm] = useState({
    code: "individual_tutor",
    name: "Individual Tutor Plan",
    pricingModel: "per_student",
    priceBdt: 0,
    perStudentFeeBdt: 15,
    orgStudentShareBdt: 5,
    platformStudentShareBdt: 10,
    maxStudents: -1,
    maxGuardians: -1,
    maxTeachers: 1,
    maxClasses: 20,
    maxAdmins: 1,
    storageLimitMb: 500,
    includedSmsCredits: 500,
  });
  const [savingPlan, setSavingPlan] = useState(false);
  const [planSavedMsg, setPlanSavedMsg] = useState<string | null>(null);

  const fetchAll = async () => {
    try {
      const [statsRes, plansRes, settingsRes, paymentsRes, orgsRes] =
        await Promise.all([
          getDashboardStats().catch(() => ({ data: null })),
          getPlans().catch(() => ({ data: [] })),
          getBillingSettings().catch(() => ({ data: null })),
          getBillingPayments().catch(() => ({ data: [] })),
          getOrganizations().catch(() => ({ data: [] })),
        ]);
      setBiStats(statsRes.data);
      setPlans(plansRes.data || []);
      setPayments(paymentsRes.data || []);
      setOrgs(orgsRes.data || []);

      if (settingsRes.data) {
        setWallets(settingsRes.data.wallets || []);
        setBanks(settingsRes.data.banks || []);
        setInstructions(settingsRes.data.instructions || "");
        setTrialDays(settingsRes.data.trialDays ?? 7);
        setSupportPhone(settingsRes.data.supportPhone || "");
        setSupportEmail(settingsRes.data.supportEmail || "");
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  // ─── Wallet & QR Handlers ───
  const handleAddWallet = () => {
    setWallets((prev) => [
      ...prev,
      {
        id: `wallet-${Date.now()}`,
        provider: "bkash",
        number: "01700000000",
        accountType: "merchant",
        label: "bKash Payment Account",
        isActive: true,
      },
    ]);
  };

  const handleUpdateWallet = (
    idx: number,
    patch: Partial<WalletConfig>
  ) => {
    setWallets((prev) =>
      prev.map((w, i) => (i === idx ? { ...w, ...patch } : w))
    );
  };

  const handleRemoveWallet = (idx: number) => {
    setWallets((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleQrFileUpload = (idx: number, file: File | undefined) => {
    if (!file) return;
    if (file.size > 1_500_000) {
      toast.error("QR image must be under 1.5 MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        handleUpdateWallet(idx, { qrImageDataUrl: reader.result });
        toast.success("QR code image loaded — click Save Settings to publish");
      }
    };
    reader.readAsDataURL(file);
  };

  // ─── Bank Handlers ───
  const handleAddBank = () => {
    setBanks((prev) => [
      ...prev,
      {
        id: `bank-${Date.now()}`,
        bankName: "",
        accountName: "",
        accountNumber: "",
        branch: "",
        routingNumber: "",
        isActive: true,
      },
    ]);
  };

  const handleUpdateBank = (idx: number, patch: Partial<BankConfig>) => {
    setBanks((prev) =>
      prev.map((b, i) => (i === idx ? { ...b, ...patch } : b))
    );
  };

  const handleRemoveBank = (idx: number) => {
    setBanks((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSavePaymentSettings = async () => {
    setSavingSettings(true);
    try {
      await updateBillingSettings({
        wallets,
        banks,
        instructions,
        trialDays: Number(trialDays),
        supportPhone,
        supportEmail,
      });
      toast.success(
        "bKash numbers, QR codes, Bank accounts & trial settings saved!"
      );
      fetchAll();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message || "Failed to save payment settings"
      );
    } finally {
      setSavingSettings(false);
    }
  };

  // ─── Payment Verification Handlers ───
  const handleApprovePayment = async (id: string) => {
    setProcessingPaymentId(id);
    try {
      await approveBillingPayment(id, "Verified via RMS Billing Panel");
      toast.success("Payment approved & organization subscription activated!");
      fetchAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to approve payment");
    } finally {
      setProcessingPaymentId(null);
    }
  };

  const handleRejectPayment = async (id: string) => {
    setProcessingPaymentId(id);
    try {
      await rejectBillingPayment(id, "TrxID could not be verified");
      toast.success("Payment submission rejected");
      fetchAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to reject payment");
    } finally {
      setProcessingPaymentId(null);
    }
  };

  // ─── Organization Trial Control Handler ───
  const handleTrialAction = async (
    orgId: string,
    action: "extend" | "expire" | "restart" | "activate",
    days?: number
  ) => {
    try {
      await controlOrganizationTrial(orgId, action, days);
      toast.success(`Organization trial action '${action}' executed!`);
      fetchAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Trial action failed");
    }
  };

  const selectPlanPreset = (p: any) => {
    setPlanForm({
      code: p.code,
      name: p.name,
      pricingModel: p.pricingModel || "per_student",
      priceBdt: p.priceBdt ?? 0,
      perStudentFeeBdt: p.perStudentFeeBdt ?? 15,
      orgStudentShareBdt: p.orgStudentShareBdt ?? 5,
      platformStudentShareBdt: p.platformStudentShareBdt ?? 10,
      maxStudents: p.maxStudents ?? -1,
      maxGuardians: p.maxGuardians ?? -1,
      maxTeachers: p.maxTeachers ?? 10,
      maxClasses: p.maxClasses ?? 50,
      maxAdmins: p.maxAdmins ?? 3,
      storageLimitMb: p.storageLimitMb ?? 500,
      includedSmsCredits: p.includedSmsCredits ?? 500,
    });
  };

  const handleSavePlan = async () => {
    setSavingPlan(true);
    setPlanSavedMsg(null);
    try {
      await upsertPlan(planForm);
      setPlanSavedMsg(
        `Tier '${planForm.name}' (${planForm.code}) updated: ৳${planForm.perStudentFeeBdt}/student (৳${planForm.orgStudentShareBdt} Org / ৳${planForm.platformStudentShareBdt} Ours)`
      );
      fetchAll();
    } catch {
      // ignore
    } finally {
      setSavingPlan(false);
    }
  };

  const orgBreakdown: any[] = biStats?.orgBreakdown || [];
  const grossBdt = biStats?.financialBi?.grossPerStudentCollectionsBdt ?? 0;
  const orgShareBdt = biStats?.financialBi?.orgRetainedShareBdt ?? 0;
  const platformMrrBdt = biStats?.financialBi?.totalPlatformMrrBdt ?? 0;
  const platformArrBdt = biStats?.financialBi?.totalPlatformArrBdt ?? 0;

  const monthlyData = (() => {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
    const baseStudents = Math.max(200, (biStats?.totalStudents ?? 1000) - 400);
    return months.map((month, i) => {
      const stu = baseStudents + i * 85;
      return {
        month,
        oursCampusBaba: stu * 10,
        orgShare: stu * 5,
      };
    });
  })();

  const planCounts: Record<string, number> = {};
  orgBreakdown.forEach((t) => {
    planCounts[t.billingPlan] = (planCounts[t.billingPlan] || 0) + 1;
  });
  const planData = Object.entries(planCounts).map(([name, value]) => ({
    name: name.replace(/_/g, " ").toUpperCase(),
    value,
  }));

  const filteredPayments = payments.filter((p) =>
    paymentFilter === "all" ? true : p.status === paymentFilter
  );
  const pendingCount = payments.filter((p) => p.status === "pending").length;

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-[115px] rounded-md" />
          ))}
        </div>
        <Skeleton className="h-[350px] rounded-md" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <Tabs defaultValue="bkash-gateway" className="space-y-6">
        <TabsList className="grid w-full grid-cols-1 sm:grid-cols-3 h-auto gap-1 p-1">
          <TabsTrigger value="bkash-gateway" className="py-2.5 text-xs font-semibold">
            bKash, QR &amp; Bank Setup + Approvals
            {pendingCount > 0 && (
              <Badge className="ml-2 bg-pink-600 text-white">{pendingCount}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="trial-control" className="py-2.5 text-xs font-semibold">
            Trial Mode &amp; Expiry Control ({orgs.length})
          </TabsTrigger>
          <TabsTrigger value="plans-splits" className="py-2.5 text-xs font-semibold">
            Plans, 15=5+10 Split &amp; BI Revenue
          </TabsTrigger>
        </TabsList>

        {/* ═══════════════════════════════════════════════════════════════════
            TAB 1: bKash Numbers, QR Upload, Bank Accounts & Payment Approvals
           ═══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="bkash-gateway" className="space-y-6">
          {/* Payment Verification Queue */}
          <Card className="border-pink-500/30">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-pink-500" />
                  Organization bKash &amp; Bank Payment Verification Queue
                </CardTitle>
                <CardDescription className="text-xs">
                  Verify TrxID submissions from organizations to activate or renew their subscriptions.
                </CardDescription>
              </div>
              <div className="flex items-center gap-1.5">
                {(["all", "pending", "approved", "rejected"] as const).map((st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={paymentFilter === st ? "default" : "outline"}
                    onClick={() => setPaymentFilter(st)}
                    className="h-7 text-xs capitalize"
                  >
                    {st}
                  </Button>
                ))}
              </div>
            </CardHeader>
            <CardContent>
              {filteredPayments.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No payment submissions matching &ldquo;{paymentFilter}&rdquo;.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Organization</TableHead>
                        <TableHead>Plan &amp; Months</TableHead>
                        <TableHead>Method &amp; Sender</TableHead>
                        <TableHead>TrxID</TableHead>
                        <TableHead>Amount (BDT)</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredPayments.map((sub) => (
                        <TableRow key={sub.id}>
                          <TableCell>
                            <div className="font-semibold text-xs">
                              {sub.tenantName}
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {sub.tenantSlug}.campusbaba.com
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            <span className="font-mono font-semibold">
                              {sub.planCode}
                            </span>{" "}
                            • {sub.months} mo
                          </TableCell>
                          <TableCell className="text-xs">
                            <div>{sub.methodLabel}</div>
                            {sub.senderNumber && (
                              <div className="font-mono text-[11px] text-muted-foreground">
                                From: {sub.senderNumber}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="font-mono font-bold text-xs text-pink-400">
                            {sub.trxId}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            <div className="font-bold">
                              ৳{Number(sub.amountBdt).toLocaleString()}
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              Quote: ৳{Number(sub.expectedAmountBdt).toLocaleString()}
                            </div>
                          </TableCell>
                          <TableCell>
                            {sub.status === "approved" ? (
                              <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30">
                                Approved
                              </Badge>
                            ) : sub.status === "rejected" ? (
                              <Badge className="bg-rose-500/15 text-rose-400 border-rose-500/30">
                                Rejected
                              </Badge>
                            ) : (
                              <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/30">
                                Pending
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            {sub.status === "pending" ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  disabled={processingPaymentId === sub.id}
                                  onClick={() => handleApprovePayment(sub.id)}
                                  className="h-7 bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={processingPaymentId === sub.id}
                                  onClick={() => handleRejectPayment(sub.id)}
                                  className="h-7 border-rose-500/30 text-rose-400 hover:bg-rose-500/10 text-xs"
                                >
                                  <XCircle className="h-3.5 w-3.5 mr-1" />
                                  Reject
                                </Button>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                {sub.reviewedAt
                                  ? new Date(sub.reviewedAt).toLocaleDateString()
                                  : "Done"}
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* bKash / Mobile Wallets & QR Code Upload Configurator */}
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <QrCode className="h-4 w-4 text-pink-500" />
                  bKash / Nagad / Rocket Numbers &amp; QR Codes (Displayed to Orgs)
                </CardTitle>
                <CardDescription className="text-xs">
                  Upload or change bKash numbers and QR code images here. Organizations immediately see these in their Billing &amp; Subscription panel.
                </CardDescription>
              </div>
              <Button size="sm" variant="outline" onClick={handleAddWallet}>
                <Plus className="h-4 w-4 mr-1.5" />
                Add bKash / Wallet
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {wallets.map((w, idx) => (
                <div
                  key={w.id || idx}
                  className="rounded-xl border border-border/70 p-4 space-y-4"
                >
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
                    <div>
                      <Label className="text-xs">Provider</Label>
                      <select
                        value={w.provider}
                        onChange={(e) =>
                          handleUpdateWallet(idx, {
                            provider: e.target.value as WalletConfig["provider"],
                          })
                        }
                        className="mt-1 flex h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                      >
                        <option value="bkash">bKash</option>
                        <option value="nagad">Nagad</option>
                        <option value="rocket">Rocket</option>
                      </select>
                    </div>

                    <div>
                      <Label className="text-xs">Account Type</Label>
                      <select
                        value={w.accountType}
                        onChange={(e) =>
                          handleUpdateWallet(idx, {
                            accountType: e.target
                              .value as WalletConfig["accountType"],
                          })
                        }
                        className="mt-1 flex h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                      >
                        <option value="merchant">Merchant</option>
                        <option value="personal">Personal</option>
                        <option value="agent">Agent</option>
                      </select>
                    </div>

                    <div>
                      <Label className="text-xs">bKash / Wallet Number (11 digits)</Label>
                      <Input
                        value={w.number}
                        onChange={(e) =>
                          handleUpdateWallet(idx, { number: e.target.value })
                        }
                        placeholder="01711223344"
                        className="mt-1 h-9 font-mono text-xs"
                      />
                    </div>

                    <div>
                      <Label className="text-xs">Display Label</Label>
                      <Input
                        value={w.label || ""}
                        onChange={(e) =>
                          handleUpdateWallet(idx, { label: e.target.value })
                        }
                        placeholder="CampusBaba Official bKash"
                        className="mt-1 h-9 text-xs"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={w.isActive}
                          onCheckedChange={(checked) =>
                            handleUpdateWallet(idx, { isActive: checked })
                          }
                        />
                        <span className="text-xs">Active</span>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleRemoveWallet(idx)}
                        className="text-rose-400 hover:text-rose-300"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  {/* QR Code Upload & Preview */}
                  <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-border/50">
                    {w.qrImageDataUrl ? (
                      <div className="flex items-center gap-3">
                        <div className="rounded-lg border-2 border-pink-500 bg-white p-1.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={w.qrImageDataUrl}
                            alt="Wallet QR"
                            className="h-16 w-16 object-contain"
                          />
                        </div>
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-emerald-400">
                            QR Code Attached
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateWallet(idx, {
                                qrImageDataUrl: undefined,
                              })
                            }
                            className="text-[11px] text-rose-400 hover:underline"
                          >
                            Remove QR Image
                          </button>
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        No QR code image uploaded for this wallet yet.
                      </span>
                    )}

                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-pink-500/40 bg-pink-500/10 px-3 py-1.5 text-xs font-semibold text-pink-300 hover:bg-pink-500/20">
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload / Change QR Code Image</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        className="hidden"
                        onChange={(e) =>
                          handleQrFileUpload(idx, e.target.files?.[0])
                        }
                      />
                    </label>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Bank Accounts Configurator */}
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-blue-400" />
                  Official Bank Accounts (Displayed to Orgs)
                </CardTitle>
                <CardDescription className="text-xs">
                  Add or update bank transfer accounts for institutional subscription payments.
                </CardDescription>
              </div>
              <Button size="sm" variant="outline" onClick={handleAddBank}>
                <Plus className="h-4 w-4 mr-1.5" />
                Add Bank Account
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {banks.map((b, idx) => (
                <div
                  key={b.id || idx}
                  className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end rounded-xl border border-border/70 p-4"
                >
                  <div>
                    <Label className="text-xs">Bank Name *</Label>
                    <Input
                      value={b.bankName}
                      onChange={(e) =>
                        handleUpdateBank(idx, { bankName: e.target.value })
                      }
                      placeholder="City Bank PLC"
                      className="mt-1 h-9 text-xs"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Account Holder Name *</Label>
                    <Input
                      value={b.accountName}
                      onChange={(e) =>
                        handleUpdateBank(idx, { accountName: e.target.value })
                      }
                      placeholder="CampusBaba Technologies Ltd."
                      className="mt-1 h-9 text-xs"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Account Number *</Label>
                    <Input
                      value={b.accountNumber}
                      onChange={(e) =>
                        handleUpdateBank(idx, { accountNumber: e.target.value })
                      }
                      placeholder="1402938475601"
                      className="mt-1 h-9 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Branch Name</Label>
                    <Input
                      value={b.branch || ""}
                      onChange={(e) =>
                        handleUpdateBank(idx, { branch: e.target.value })
                      }
                      placeholder="Gulshan Branch"
                      className="mt-1 h-9 text-xs"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Routing Number</Label>
                    <Input
                      value={b.routingNumber || ""}
                      onChange={(e) =>
                        handleUpdateBank(idx, { routingNumber: e.target.value })
                      }
                      placeholder="225261729"
                      className="mt-1 h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={b.isActive}
                        onCheckedChange={(checked) =>
                          handleUpdateBank(idx, { isActive: checked })
                        }
                      />
                      <span className="text-xs">Active</span>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleRemoveBank(idx)}
                      className="text-rose-400 hover:text-rose-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Default Trial Duration & Payment Instructions */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">
                Default Free Trial Length &amp; Billing Instructions
              </CardTitle>
              <CardDescription className="text-xs">
                Control how many days self-service organizations get in trial mode (default 7 days = 1 week) and the instructions shown on their billing panel.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <Label className="text-xs">
                    Default Free Trial Days (Self-Service Orgs)
                  </Label>
                  <Input
                    type="number"
                    min={0}
                    max={90}
                    value={trialDays}
                    onChange={(e) => setTrialDays(Number(e.target.value))}
                    className="mt-1 font-mono"
                  />
                </div>
                <div>
                  <Label className="text-xs">Billing Support Phone</Label>
                  <Input
                    value={supportPhone}
                    onChange={(e) => setSupportPhone(e.target.value)}
                    placeholder="+880 1711-223344"
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">Billing Support Email</Label>
                  <Input
                    value={supportEmail}
                    onChange={(e) => setSupportEmail(e.target.value)}
                    placeholder="billing@campusbaba.com"
                    className="mt-1"
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs">Payment Instructions for Organizations</Label>
                <Input
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="mt-1"
                />
              </div>

              <div className="flex justify-end">
                <Button
                  onClick={handleSavePaymentSettings}
                  disabled={savingSettings}
                  className="bg-pink-600 hover:bg-pink-700 text-white"
                >
                  <Save className="h-4 w-4 mr-1.5" />
                  {savingSettings
                    ? "Saving bKash, QR & Bank Info..."
                    : "Save All bKash, QR & Bank Settings"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ═══════════════════════════════════════════════════════════════════
            TAB 2: Organization Trial Mode & Expiry Controller
           ═══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="trial-control" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-400" />
                Organization Trial &amp; Subscription Lifecycle Controller
              </CardTitle>
              <CardDescription className="text-xs">
                Control trial mode for every organization: expire a 1-week trial immediately to force payment, extend trial days, restart a 7-day trial, or activate a paid subscription.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Organization</TableHead>
                      <TableHead>Plan</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Trial / Period End</TableHead>
                      <TableHead className="text-right">
                        Trial &amp; Subscription Controls
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {orgs.map((org) => (
                      <TableRow key={org.id || org._id || org.subdomain}>
                        <TableCell>
                          <div className="font-semibold text-xs">{org.name}</div>
                          <div className="font-mono text-[11px] text-muted-foreground">
                            {org.subdomain}.campusbaba.com
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {org.billingPlan}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={
                              org.subscriptionStatus === "active"
                                ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                                : org.subscriptionStatus === "trialing"
                                ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                                : "bg-rose-500/15 text-rose-400 border-rose-500/30"
                            }
                          >
                            {String(org.subscriptionStatus).toUpperCase()}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {org.subscriptionStatus === "trialing" && org.trialEndsAt
                            ? `Trial ends ${new Date(org.trialEndsAt).toLocaleDateString()}`
                            : org.currentPeriodEnd
                            ? `Period ends ${new Date(org.currentPeriodEnd).toLocaleDateString()}`
                            : "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                handleTrialAction(org.subdomain, "expire")
                              }
                              className="h-7 text-xs border-rose-500/30 text-rose-400 hover:bg-rose-500/10"
                            >
                              <ShieldAlert className="h-3.5 w-3.5 mr-1" />
                              Expire Trial
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                handleTrialAction(org.subdomain, "extend", 7)
                              }
                              className="h-7 text-xs border-amber-500/30 text-amber-400 hover:bg-amber-500/10"
                            >
                              +7 Days
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                handleTrialAction(org.subdomain, "restart")
                              }
                              className="h-7 text-xs"
                            >
                              <RotateCcw className="h-3.5 w-3.5 mr-1" />
                              Restart 7d Trial
                            </Button>
                            <Button
                              size="sm"
                              onClick={() =>
                                handleTrialAction(org.subdomain, "activate", 30)
                              }
                              className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                              Activate (30d)
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ═══════════════════════════════════════════════════════════════════
            TAB 3: Existing Plans, 15=5+10 Splits & BI Revenue
           ═══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="plans-splits" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <StatCard
              title="CampusBaba Net MRR (Ours)"
              value={platformMrrBdt}
              subtitle="৳10/student + Base Tier Fees"
              icon={DollarSign}
              tone="emerald"
              formatValue={(v) => `৳${v.toLocaleString()}`}
              trend={{ value: 15, label: "net", positive: true }}
            />
            <StatCard
              title="Annual Run Rate (ARR)"
              value={platformArrBdt}
              subtitle="12-month projected net"
              icon={TrendingUp}
              tone="violet"
              formatValue={(v) => `৳${v.toLocaleString()}`}
            />
            <StatCard
              title="Organization Share (৳5/stu)"
              value={orgShareBdt}
              subtitle={`Out of ৳${grossBdt.toLocaleString()} gross`}
              icon={CreditCard}
              tone="cyan"
              formatValue={(v) => `৳${v.toLocaleString()}`}
            />
            <StatCard
              title="Active SaaS Tiers"
              value={plans.length}
              subtitle={`${biStats?.totalStudents ?? 0} billable students`}
              icon={Layers}
              tone="amber"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <ChartCard
              title="Per-Student Revenue Split Trend (৳15 = ৳10 Ours + ৳5 Org)"
              subtitle="6-month trajectory"
              className="lg:col-span-7"
            >
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={monthlyData}
                    margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--border)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="month"
                      stroke="var(--muted-foreground)"
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="var(--muted-foreground)"
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: "12px" }} />
                    <Bar
                      dataKey="oursCampusBaba"
                      name="CampusBaba Share (৳10/stu)"
                      stackId="a"
                      fill="var(--chart-1)"
                    />
                    <Bar
                      dataKey="orgShare"
                      name="Organization Share (৳5/stu)"
                      stackId="a"
                      fill="var(--chart-2)"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard
              title="Organizations by Tier"
              subtitle="Distribution across plans"
              className="lg:col-span-5"
            >
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={planData}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={82}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {planData.map((_, i) => (
                        <Cell
                          key={i}
                          fill={MONO_PALETTE[i % MONO_PALETTE.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: "11px" }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </div>

          {/* SaaS Plan Pricing & Quota Configurator */}
          <Card className="border-border">
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <CardTitle className="text-sm font-semibold">
                    SaaS Tier Quota &amp; Per-Student Split Configurator
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Select a preset tier below to configure quotas and ৳15 = ৳5 + ৳10 BDT split
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {plans.map((p: any) => (
                    <Button
                      key={p.code}
                      size="sm"
                      variant={planForm.code === p.code ? "default" : "outline"}
                      onClick={() => selectPlanPreset(p)}
                      className="text-xs h-7"
                    >
                      {p.name}
                    </Button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
                <div>
                  <Label className="text-xs">Plan Code</Label>
                  <Input
                    value={planForm.code}
                    onChange={(e) =>
                      setPlanForm({ ...planForm, code: e.target.value })
                    }
                    className="mt-1 font-mono text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <Label className="text-xs">Display Name</Label>
                  <Input
                    value={planForm.name}
                    onChange={(e) =>
                      setPlanForm({ ...planForm, name: e.target.value })
                    }
                    className="mt-1 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-xs">Per-Student Fee (৳)</Label>
                  <Input
                    type="number"
                    value={planForm.perStudentFeeBdt}
                    onChange={(e) => {
                      const total = Number(e.target.value);
                      const orgS = planForm.orgStudentShareBdt;
                      setPlanForm({
                        ...planForm,
                        perStudentFeeBdt: total,
                        platformStudentShareBdt: Math.max(0, total - orgS),
                      });
                    }}
                    className="mt-1 font-mono text-xs"
                  />
                </div>
                <div>
                  <Label className="text-xs">Org Share (৳)</Label>
                  <Input
                    type="number"
                    value={planForm.orgStudentShareBdt}
                    onChange={(e) => {
                      const orgS = Number(e.target.value);
                      setPlanForm({
                        ...planForm,
                        orgStudentShareBdt: orgS,
                        platformStudentShareBdt: Math.max(
                          0,
                          planForm.perStudentFeeBdt - orgS
                        ),
                      });
                    }}
                    className="mt-1 font-mono text-xs"
                  />
                </div>
                <div>
                  <Label className="text-xs">Our Share (৳)</Label>
                  <Input
                    type="number"
                    value={planForm.platformStudentShareBdt}
                    onChange={(e) =>
                      setPlanForm({
                        ...planForm,
                        platformStudentShareBdt: Number(e.target.value),
                      })
                    }
                    className="mt-1 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button onClick={handleSavePlan} disabled={savingPlan}>
                  {savingPlan ? "Saving..." : "Save Tier Rules"}
                </Button>
              </div>
              {planSavedMsg && (
                <p className="text-xs text-emerald-400 font-mono">
                  {planSavedMsg}
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
