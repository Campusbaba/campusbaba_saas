"use client";
import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

const MESSAGES: Record<string, { title: string; body: string; tone: string }> = {
  paid: { title: "Payment received", body: "Thank you. The receipt has been added to the invoice, and an SMS is sent to the guardian's number when SMS is on.", tone: "text-green-700" },
  already_paid: { title: "Payment already recorded", body: "This payment was recorded earlier. No further action is needed.", tone: "text-green-700" },
  needs_review: { title: "Payment received, under review", body: "The gateway confirmed your payment, but it did not match the invoice exactly. The accounts office will check it and update the invoice. Keep your transaction ID.", tone: "text-amber-700" },
  cancelled: { title: "Payment cancelled", body: "No money was taken. You can try again from the fees page.", tone: "text-muted-foreground" },
  failed: { title: "Payment not completed", body: "The payment could not be confirmed. If money was deducted, contact the accounts office with your transaction ID.", tone: "text-red-700" },
};

function Result() {
  const q = useSearchParams();
  const status = q.get("status") || "failed";
  const m = MESSAGES[status] || MESSAGES.failed;
  const ref = (q.get("ref") || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="card max-w-md w-full p-6 space-y-3 text-center">
        <h1 className={`text-xl font-semibold ${m.tone}`}>{m.title}</h1>
        <p className="text-sm text-muted-foreground">{m.body}</p>
        {ref && <p className="text-xs text-muted-foreground">Reference: {ref}</p>}
        <Link href="/login" className="inline-block text-sm underline">Back to CampusBaba</Link>
      </div>
    </main>
  );
}

export default function PaymentResultPage() {
  return (
    <Suspense>
      <Result />
    </Suspense>
  );
}
