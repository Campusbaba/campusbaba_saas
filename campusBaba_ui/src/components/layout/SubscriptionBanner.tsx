"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useBilling } from "@/hooks/useBilling";
import { useAuth } from "@/hooks/useAuth";
import { Clock, ShieldAlert, CreditCard, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SubscriptionBanner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { role } = useAuth();
  const isOrgAdmin = role === "superadmin" || role === "admin";
  const { overview, refetch } = useBilling(isOrgAdmin);

  useEffect(() => {
    const onExpired = () => {
      refetch();
      if (!pathname.startsWith("/admin/billing")) {
        router.push("/admin/billing");
      }
    };
    window.addEventListener("campusbaba:subscription-expired", onExpired);
    return () =>
      window.removeEventListener("campusbaba:subscription-expired", onExpired);
  }, [pathname, refetch, router]);

  const isBillingPage = pathname.startsWith("/admin/billing");
  const isExpired = Boolean(overview?.isExpired || overview?.status === "past_due");
  const isTrialing = overview?.status === "trialing";

  return (
    <>
      {/* Top Trial Countdown / Expired Bar */}
      {isOrgAdmin && overview && (isTrialing || isExpired) && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-medium border-b ${
            isExpired
              ? "bg-rose-600 text-white border-rose-700"
              : "bg-amber-500/15 text-amber-900 dark:text-amber-200 border-amber-500/30"
          }`}
        >
          <div className="flex items-center gap-2">
            {isExpired ? (
              <ShieldAlert className="h-4 w-4 shrink-0" />
            ) : (
              <Clock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <span>
              {isExpired ? (
                <>
                  <strong>Free Trial / Subscription Expired:</strong> Payment is required to continue using organization modules.
                </>
              ) : (
                <>
                  <strong>7-Day Free Trial Mode:</strong>{" "}
                  {overview.daysLeft !== null ? `${overview.daysLeft} day(s) left` : "Active"}
                  {overview.trialEndsAt
                    ? ` (Expires ${new Date(overview.trialEndsAt).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                      })})`
                    : ""}
                  . Pay via bKash number, QR code, or Bank anytime.
                </>
              )}
            </span>
          </div>

          {!isBillingPage && (
            <Link
              href="/admin/billing"
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                isExpired
                  ? "bg-white text-rose-700 hover:bg-rose-50"
                  : "bg-amber-600 text-white hover:bg-amber-700"
              }`}
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span>{isExpired ? "Pay Now (bKash / QR / Bank)" : "Billing & Renewal"}</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
          )}
        </div>
      )}

      {/* Lock other admin screens when trial/subscription has expired */}
      {isOrgAdmin && isExpired && !isBillingPage ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="max-w-lg rounded-2xl border border-rose-200 bg-rose-50/70 p-8 shadow-sm dark:border-rose-900 dark:bg-rose-950/30">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-600 text-white">
              <ShieldAlert className="h-8 w-8" />
            </div>
            <h2 className="text-xl font-bold text-foreground">
              Your 1-Week Free Trial Has Expired
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              To continue accessing students, attendance, exams, and organization features for{" "}
              <strong className="text-foreground">{overview?.tenant.name}</strong>, please complete your subscription payment using our official{" "}
              <strong className="text-foreground">bKash Number / QR Code</strong> or{" "}
              <strong className="text-foreground">Bank Account</strong>.
            </p>
            <div className="mt-6">
              <Button
                onClick={() => router.push("/admin/billing")}
                className="bg-rose-600 hover:bg-rose-700 text-white font-semibold px-6 h-11 rounded-xl"
              >
                <CreditCard className="mr-2 h-4 w-4" />
                Go to Billing &amp; Subscription (bKash / QR)
              </Button>
            </div>
          </div>
        </div>
      ) : (
        children
      )}
    </>
  );
}
