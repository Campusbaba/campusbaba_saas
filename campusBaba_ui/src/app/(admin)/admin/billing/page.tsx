"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/layout/Header";
import { useBilling, MobileWalletInfo } from "@/hooks/useBilling";
import {
  CreditCard,
  QrCode,
  Landmark,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Send,
  Loader2,
  Sparkles,
  Phone,
  Mail,
  ShieldAlert,
  Calendar,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/lib/toast";

const WALLET_COLORS: Record<string, { badge: string; border: string; bg: string; label: string }> = {
  bkash: {
    badge: "bg-pink-600 text-white",
    border: "border-pink-300 dark:border-pink-800",
    bg: "bg-pink-50/70 dark:bg-pink-950/25",
    label: "bKash",
  },
  nagad: {
    badge: "bg-orange-600 text-white",
    border: "border-orange-300 dark:border-orange-800",
    bg: "bg-orange-50/70 dark:bg-orange-950/25",
    label: "Nagad",
  },
  rocket: {
    badge: "bg-purple-600 text-white",
    border: "border-purple-300 dark:border-purple-800",
    bg: "bg-purple-50/70 dark:bg-purple-950/25",
    label: "Rocket",
  },
};

const DURATION_OPTIONS = [
  { months: 1, label: "1 Month" },
  { months: 3, label: "3 Months" },
  { months: 6, label: "6 Months" },
  { months: 12, label: "12 Months (1 Year)" },
];

export default function OrganizationBillingPage() {
  const { overview, isLoading, submitPayment } = useBilling(true);

  const [selectedPlanCode, setSelectedPlanCode] = useState<string>("");
  const [selectedMonths, setSelectedMonths] = useState<number>(1);
  const [selectedMethodId, setSelectedMethodId] = useState<string>("");
  const [senderNumber, setSenderNumber] = useState<string>("");
  const [trxId, setTrxId] = useState<string>("");
  const [amountBdt, setAmountBdt] = useState<string>("");
  const [note, setNote] = useState<string>("");

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [qrModalWallet, setQrModalWallet] = useState<MobileWalletInfo | null>(null);

  // Sync defaults once overview loads
  useEffect(() => {
    if (!overview) return;
    if (!selectedPlanCode) {
      setSelectedPlanCode(overview.currentPlanCode || overview.plans[0]?.code || "campus_connect");
    }
    if (!selectedMethodId) {
      const firstWallet = overview.paymentInfo.wallets[0];
      const firstBank = overview.paymentInfo.banks[0];
      if (firstWallet) setSelectedMethodId(firstWallet.id);
      else if (firstBank) setSelectedMethodId(firstBank.id);
    }
  }, [overview, selectedPlanCode, selectedMethodId]);

  // Auto-calculate amount whenever plan or months changes
  useEffect(() => {
    if (!overview || !selectedPlanCode) return;
    const plan = overview.plans.find((p) => p.code === selectedPlanCode);
    if (plan && plan.quote && plan.quote[String(selectedMonths)] !== undefined) {
      setAmountBdt(String(plan.quote[String(selectedMonths)]));
    }
  }, [overview, selectedPlanCode, selectedMonths]);

  const copyText = (key: string, value: string, label: string) => {
    navigator.clipboard.writeText(value);
    setCopiedId(key);
    toast.success(`${label} copied`);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlanCode) {
      toast.error("Please select a plan");
      return;
    }
    if (!selectedMethodId) {
      toast.error("Please choose a bKash wallet or Bank payment method");
      return;
    }
    if (!trxId.trim()) {
      toast.error("Please enter your Transaction ID (TrxID)");
      return;
    }
    try {
      await submitPayment.mutateAsync({
        planCode: selectedPlanCode,
        months: selectedMonths,
        amountBdt: Number(amountBdt),
        method: selectedMethodId,
        trxId: trxId.trim().toUpperCase(),
        senderNumber: senderNumber.trim() || undefined,
        note: note.trim() || undefined,
      });
      toast.success(
        "Payment submitted! RMS will verify your TrxID and activate your subscription."
      );
      setTrxId("");
      setNote("");
    } catch (err: any) {
      toast.error(err.message || "Failed to submit payment");
    }
  };

  if (isLoading || !overview) {
    return (
      <>
        <Header title="Billing & Subscription" />
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
        </div>
      </>
    );
  }

  const wallets = overview.paymentInfo.wallets || [];
  const banks = overview.paymentInfo.banks || [];
  const currentPlan =
    overview.plans.find((p) => p.code === overview.currentPlanCode) ||
    overview.plans[0];

  const isTrialing = overview.status === "trialing";
  const isExpired = overview.isExpired || overview.status === "past_due";
  const isActive = overview.status === "active";

  return (
    <>
      <Header title="Billing & Subscription (bKash / QR / Bank)" />

      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto w-full">
        {/* ─── Subscription & Trial Status Banner Card ─── */}
        <div
          className={`rounded-2xl border p-5 sm:p-6 shadow-sm ${
            isExpired
              ? "border-rose-300 bg-rose-50/90 dark:border-rose-800 dark:bg-rose-950/30"
              : isTrialing
              ? "border-amber-300 bg-amber-50/80 dark:border-amber-800 dark:bg-amber-950/25"
              : "border-emerald-300 bg-emerald-50/80 dark:border-emerald-800 dark:bg-emerald-950/25"
          }`}
        >
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                {isExpired ? (
                  <Badge className="bg-rose-600 text-white gap-1">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Trial / Subscription Expired — Payment Required
                  </Badge>
                ) : isTrialing ? (
                  <Badge className="bg-amber-600 text-white gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    7-Day Free Trial Active
                  </Badge>
                ) : (
                  <Badge className="bg-emerald-600 text-white gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Subscription Active
                  </Badge>
                )}
                <span className="text-xs font-mono text-muted-foreground">
                  {overview.tenant.subdomain}.campusbaba.com
                </span>
              </div>

              <h2 className="text-xl font-bold text-foreground">
                {overview.tenant.name} — {currentPlan?.name || overview.currentPlanCode}
              </h2>

              <p className="text-sm text-muted-foreground">
                {isExpired ? (
                  <>
                    Your free trial or billing period has expired. Please pay via{" "}
                    <strong className="text-foreground">bKash Number / QR Code</strong> or{" "}
                    <strong className="text-foreground">Bank Account</strong> below and submit your{" "}
                    <strong className="text-foreground">TrxID</strong> to restore full access.
                  </>
                ) : isTrialing ? (
                  <>
                    You are currently on your free trial.{" "}
                    {overview.daysLeft !== null && (
                      <strong className="text-foreground">
                        {overview.daysLeft} day(s) remaining
                      </strong>
                    )}{" "}
                    {overview.trialEndsAt && (
                      <>
                        (expires on{" "}
                        {new Date(overview.trialEndsAt).toLocaleDateString("en-GB", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                        ).
                      </>
                    )}{" "}
                    You can pay early anytime via bKash or Bank below.
                  </>
                ) : (
                  <>
                    Your subscription is active
                    {overview.currentPeriodEnd
                      ? ` through ${new Date(overview.currentPeriodEnd).toLocaleDateString(
                          "en-GB",
                          { day: "numeric", month: "short", year: "numeric" }
                        )}`
                      : ""}
                    {overview.daysLeft !== null ? ` (${overview.daysLeft} days left)` : ""}.
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-wrap gap-3 shrink-0">
              <div className="rounded-xl border bg-background/90 px-4 py-2.5 text-center">
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  Days Remaining
                </p>
                <p className="text-2xl font-extrabold text-foreground">
                  {overview.daysLeft !== null ? `${overview.daysLeft}d` : "∞"}
                </p>
              </div>
              <div className="rounded-xl border bg-background/90 px-4 py-2.5 text-center">
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  Active Students
                </p>
                <p className="text-2xl font-extrabold text-foreground">
                  {overview.usage.students}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* ─── Step-by-Step bKash / QR & Bank Payment Panel ─── */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* LEFT 7 COLS: Official bKash Wallets + QR Codes + Bank Accounts */}
          <div className="space-y-6 lg:col-span-7">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <QrCode className="h-5 w-5 text-pink-600" />
                  Official bKash / Mobile Wallets &amp; Scannable QR Codes
                </CardTitle>
                <CardDescription>
                  {overview.paymentInfo.instructions}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {wallets.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No mobile wallets configured yet. Please contact billing support.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-4">
                    {wallets.map((w) => {
                      const style = WALLET_COLORS[w.provider] || WALLET_COLORS.bkash;
                      const isSelected = selectedMethodId === w.id;
                      return (
                        <div
                          key={w.id}
                          onClick={() => setSelectedMethodId(w.id)}
                          className={`cursor-pointer rounded-xl border p-4 transition ${
                            style.border
                          } ${style.bg} ${
                            isSelected ? "ring-2 ring-pink-600" : "hover:opacity-95"
                          }`}
                        >
                          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge className={style.badge}>
                                  {style.label}
                                </Badge>
                                <Badge variant="outline" className="capitalize">
                                  {w.accountType} Account
                                </Badge>
                                {isSelected && (
                                  <Badge className="bg-emerald-600 text-white">
                                    Selected Method
                                  </Badge>
                                )}
                              </div>

                              {w.label && (
                                <p className="text-xs font-medium text-muted-foreground">
                                  {w.label}
                                </p>
                              )}

                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xl font-extrabold tracking-wide text-foreground">
                                  {w.number}
                                </span>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2.5 text-xs"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    copyText(w.id, w.number, `${style.label} number`);
                                  }}
                                >
                                  {copiedId === w.id ? (
                                    <>
                                      <Check className="mr-1 h-3.5 w-3.5 text-emerald-600" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="mr-1 h-3.5 w-3.5" />
                                      Copy No
                                    </>
                                  )}
                                </Button>
                              </div>
                            </div>

                            {/* Scannable QR Code */}
                            {w.qrImageDataUrl && (
                              <div className="flex flex-col items-center gap-1.5 shrink-0">
                                <div
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setQrModalWallet(w);
                                  }}
                                  className="group relative overflow-hidden rounded-xl border-2 border-pink-500 bg-white p-1.5 shadow-sm"
                                  title="Click to enlarge QR Code"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={w.qrImageDataUrl}
                                    alt={`${style.label} QR Code`}
                                    className="h-28 w-28 object-contain"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setQrModalWallet(w);
                                  }}
                                  className="text-[11px] font-semibold text-pink-700 hover:underline dark:text-pink-400"
                                >
                                  Tap to Enlarge QR
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Bank Accounts Section */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Landmark className="h-5 w-5 text-blue-600" />
                  Official Bank Transfer Accounts (BEFTN / NPSB / RTGS)
                </CardTitle>
                <CardDescription>
                  Prefer bank deposit or online banking? Transfer to any account below and submit the reference/TrxID.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {banks.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No bank accounts listed.
                  </p>
                ) : (
                  banks.map((b) => {
                    const isSelected = selectedMethodId === b.id;
                    return (
                      <div
                        key={b.id}
                        onClick={() => setSelectedMethodId(b.id)}
                        className={`cursor-pointer rounded-xl border p-4 transition ${
                          isSelected
                            ? "border-blue-600 bg-blue-50/40 ring-2 ring-blue-600/20 dark:bg-blue-950/25"
                            : "border-border hover:bg-muted/40"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-foreground">{b.bankName}</span>
                            {b.branch && (
                              <Badge variant="outline" className="text-xs">
                                {b.branch}
                              </Badge>
                            )}
                          </div>
                          {isSelected && (
                            <Badge className="bg-blue-700 text-white">Selected</Badge>
                          )}
                        </div>
                        <div className="mt-2 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
                          <div>
                            <span className="text-muted-foreground">Account Name</span>
                            <p className="font-semibold text-foreground">{b.accountName}</p>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Account Number</span>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-foreground">
                                {b.accountNumber}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  copyText(b.id, b.accountNumber, "Account number");
                                }}
                                className="text-blue-600 hover:underline"
                              >
                                {copiedId === b.id ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                          {b.routingNumber && (
                            <div>
                              <span className="text-muted-foreground">Routing Number</span>
                              <p className="font-mono font-semibold text-foreground">
                                {b.routingNumber}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}

                {(overview.paymentInfo.supportPhone || overview.paymentInfo.supportEmail) && (
                  <div className="mt-3 flex flex-wrap items-center gap-4 rounded-lg bg-muted/50 px-3.5 py-2.5 text-xs text-muted-foreground">
                    {overview.paymentInfo.supportPhone && (
                      <span className="flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5" />
                        Billing Hotline:{" "}
                        <strong className="text-foreground">
                          {overview.paymentInfo.supportPhone}
                        </strong>
                      </span>
                    )}
                    {overview.paymentInfo.supportEmail && (
                      <span className="flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5" />
                        Support:{" "}
                        <strong className="text-foreground">
                          {overview.paymentInfo.supportEmail}
                        </strong>
                      </span>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* RIGHT 5 COLS: Submit TrxID & Activate Subscription Form */}
          <div className="lg:col-span-5">
            <Card className="border-blue-200 dark:border-blue-900 shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CreditCard className="h-5 w-5 text-blue-600" />
                  Submit Payment &amp; Activate Subscription
                </CardTitle>
                <CardDescription>
                  After paying via bKash number, QR code, or Bank, submit your TrxID below.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handlePaymentSubmit} className="space-y-4">
                  {/* Plan selector */}
                  <div>
                    <Label>Subscription Plan</Label>
                    <select
                      value={selectedPlanCode}
                      onChange={(e) => setSelectedPlanCode(e.target.value)}
                      className="mt-1.5 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      {overview.plans.map((p) => (
                        <option key={p.code} value={p.code}>
                          {p.name} (
                          {p.priceBdt > 0
                            ? `৳${p.priceBdt}/mo`
                            : `৳${p.perStudentFeeBdt}/student`}
                          )
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Duration selector */}
                  <div>
                    <Label>Billing Duration</Label>
                    <div className="mt-1.5 grid grid-cols-2 gap-2">
                      {DURATION_OPTIONS.map((d) => {
                        const active = selectedMonths === d.months;
                        return (
                          <button
                            key={d.months}
                            type="button"
                            onClick={() => setSelectedMonths(d.months)}
                            className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                              active
                                ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                                : "border-border hover:bg-muted"
                            }`}
                          >
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Method selector */}
                  <div>
                    <Label>Paid To (bKash / Wallet / Bank) *</Label>
                    <select
                      value={selectedMethodId}
                      onChange={(e) => setSelectedMethodId(e.target.value)}
                      className="mt-1.5 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="">-- Select payment destination --</option>
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.provider.toUpperCase()} ({w.accountType}) — {w.number}
                        </option>
                      ))}
                      {banks.map((b) => (
                        <option key={b.id} value={b.id}>
                          BANK: {b.bankName} — A/C {b.accountNumber}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="amount-bdt">Amount Paid (BDT ৳) *</Label>
                      <Input
                        id="amount-bdt"
                        type="number"
                        min="1"
                        step="any"
                        value={amountBdt}
                        onChange={(e) => setAmountBdt(e.target.value)}
                        required
                        className="mt-1.5 font-mono font-bold"
                      />
                    </div>

                    <div>
                      <Label htmlFor="sender-num">Sender bKash / Phone No</Label>
                      <Input
                        id="sender-num"
                        placeholder="017XXXXXXXX"
                        value={senderNumber}
                        onChange={(e) => setSenderNumber(e.target.value)}
                        className="mt-1.5 font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="trx-id">Transaction ID (TrxID / Bank Ref) *</Label>
                    <Input
                      id="trx-id"
                      placeholder="e.g. BKA92837465"
                      value={trxId}
                      onChange={(e) => setTrxId(e.target.value.toUpperCase())}
                      required
                      className="mt-1.5 font-mono uppercase tracking-wider"
                    />
                  </div>

                  <div>
                    <Label htmlFor="pay-note">Note / Reference (Optional)</Label>
                    <Input
                      id="pay-note"
                      placeholder="Any additional note for RMS billing verification"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      className="mt-1.5"
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={submitPayment.isPending}
                    className="w-full h-11 bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-700 hover:to-rose-700 text-white font-semibold"
                  >
                    {submitPayment.isPending ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Submitting TrxID...
                      </>
                    ) : (
                      <>
                        <Send className="mr-2 h-4 w-4" />
                        Submit Payment for Verification
                      </>
                    )}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* ─── Payment Submissions History ─── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Payment Submissions &amp; Verification History
            </CardTitle>
            <CardDescription>
              Track your bKash and Bank payment verifications processed by CampusBaba RMS.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {overview.payments.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No payment submissions yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase text-muted-foreground">
                      <th className="py-2.5 pr-4">Date</th>
                      <th className="py-2.5 pr-4">TrxID</th>
                      <th className="py-2.5 pr-4">Method</th>
                      <th className="py-2.5 pr-4">Plan &amp; Duration</th>
                      <th className="py-2.5 pr-4">Amount</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5">Review Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {overview.payments.map((sub) => (
                      <tr key={sub.id}>
                        <td className="py-3 pr-4 text-xs text-muted-foreground">
                          {new Date(sub.createdAt).toLocaleDateString("en-GB", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </td>
                        <td className="py-3 pr-4 font-mono font-bold">
                          {sub.trxId}
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          <div>{sub.methodLabel}</div>
                          {sub.senderNumber && (
                            <div className="font-mono text-muted-foreground">
                              From: {sub.senderNumber}
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          <span className="font-semibold">{sub.planCode}</span> •{" "}
                          {sub.months} mo
                        </td>
                        <td className="py-3 pr-4 font-mono font-semibold">
                          ৳{sub.amountBdt.toLocaleString()}
                        </td>
                        <td className="py-3 pr-4">
                          {sub.status === "approved" ? (
                            <Badge className="bg-emerald-600 text-white">
                              Approved
                            </Badge>
                          ) : sub.status === "rejected" ? (
                            <Badge className="bg-rose-600 text-white">
                              Rejected
                            </Badge>
                          ) : (
                            <Badge className="bg-amber-600 text-white">
                              Pending Verification
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 text-xs text-muted-foreground">
                          {sub.reviewNote || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Enlarge QR Code Dialog */}
      <Dialog
        open={Boolean(qrModalWallet)}
        onOpenChange={(open) => !open && setQrModalWallet(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-pink-600" />
              Scan {qrModalWallet?.provider.toUpperCase()} QR Code to Pay
            </DialogTitle>
          </DialogHeader>
          {qrModalWallet && (
            <div className="flex flex-col items-center space-y-4 py-3">
              {qrModalWallet.qrImageDataUrl && (
                <div className="rounded-2xl border-4 border-pink-600 bg-white p-4 shadow-md">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrModalWallet.qrImageDataUrl}
                    alt="Payment QR Code"
                    className="h-64 w-64 object-contain"
                  />
                </div>
              )}
              <div className="text-center">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">
                  {qrModalWallet.provider.toUpperCase()} ({qrModalWallet.accountType})
                </p>
                <p className="font-mono text-2xl font-extrabold text-foreground">
                  {qrModalWallet.number}
                </p>
                {qrModalWallet.label && (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {qrModalWallet.label}
                  </p>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
