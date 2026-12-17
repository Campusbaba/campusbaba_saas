"use client";

import { useSession, signOut } from "next-auth/react";

/** Always-visible notice while platform support is signed in to this organization. */
export function SupportSessionBanner() {
  const { data } = useSession();
  const mode = (data?.user as any)?.impersonationMode as "read" | "write" | null | undefined;
  if (!mode) return null;
  return (
    <div
      role="status"
      className={`sticky top-0 z-[100] flex items-center justify-center gap-3 px-4 py-1.5 text-xs font-medium ${
        mode === "write" ? "bg-red-600 text-white" : "bg-amber-400 text-slate-900"
      }`}
    >
      <span>
        {mode === "write"
          ? "Platform support session with WRITE access. Every change is audited."
          : "Read-only platform support session. Changes are blocked and every page view is audited."}
      </span>
      <button type="button" onClick={() => signOut({ callbackUrl: "/login" })} className="underline underline-offset-2">
        End session
      </button>
    </div>
  );
}
