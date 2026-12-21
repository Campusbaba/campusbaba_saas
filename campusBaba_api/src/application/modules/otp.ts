import crypto from "crypto";
import { container } from "../../composition/container";
import { RlsTenantStore } from "../../infrastructure/persistence/postgres/rlsTransaction";

/**
 * One-time codes (6 digits, 10 minutes, 5 attempts) stored only as keyed hashes.
 * Tenant codes (password reset) live in the tenant's `otp_codes` table under RLS;
 * platform codes (self-signup phone verification) live in the cache.
 */
export const OTP_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;

export type OtpPurpose = "password_reset" | "signup" | "phone_verify";

function pepper(): string {
  return container.config.auth.encryptionKey;
}

export function hashOtp(purpose: string, destination: string, code: string): string {
  return crypto.createHmac("sha256", pepper()).update(`${purpose}|${destination.toLowerCase()}|${code}`).digest("hex");
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ---------------------------------------------------------------------------
// Tenant OTP (RLS table otp_codes)
// ---------------------------------------------------------------------------
export function issueTenantOtp(tenantId: string, purpose: OtpPurpose, destination: string, subjectId: string): string {
  const code = generateOtpCode();
  RlsTenantStore.runWithTenantContext({ tenantId }, () => {
    // Invalidate older unconsumed codes for the same subject/purpose.
    for (const old of container.rlsStore.findMany<any>(
      "otp_codes",
      (o) => o.subjectId === subjectId && o.purpose === purpose && !o.consumedAt
    )) {
      container.rlsStore.updateById("otp_codes", String(old.id), { consumedAt: new Date(), superseded: true });
    }
    container.rlsStore.insert("otp_codes", {
      purpose,
      destination,
      subjectId,
      codeHash: hashOtp(purpose, subjectId, code),
      attempts: 0,
      expiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60_000),
      consumedAt: null,
    });
  });
  return code;
}

/** Verifies and consumes a tenant OTP. Throws with a user-safe message on failure. */
export function consumeTenantOtp(tenantId: string, purpose: OtpPurpose, subjectId: string, code: string): void {
  RlsTenantStore.runWithTenantContext({ tenantId }, () => {
    const rows = container.rlsStore
      .findMany<any>("otp_codes", (o) => o.subjectId === subjectId && o.purpose === purpose && !o.consumedAt)
      .sort((a, b) => new Date(b.expiresAt).getTime() - new Date(a.expiresAt).getTime());
    const row = rows[0];
    if (!row || new Date(row.expiresAt).getTime() < Date.now()) throw new Error("The code is invalid or has expired");
    if ((row.attempts || 0) >= MAX_ATTEMPTS) {
      container.rlsStore.updateById("otp_codes", String(row.id), { consumedAt: new Date() });
      throw new Error("Too many attempts. Request a new code.");
    }
    const ok = /^\d{6}$/.test(String(code || "")) && safeEqualHex(row.codeHash, hashOtp(purpose, subjectId, String(code)));
    if (!ok) {
      container.rlsStore.updateById("otp_codes", String(row.id), { attempts: (row.attempts || 0) + 1 });
      throw new Error("The code is invalid or has expired");
    }
    container.rlsStore.updateById("otp_codes", String(row.id), { consumedAt: new Date() });
  });
}

// ---------------------------------------------------------------------------
// Platform OTP (cache) — used before a tenant exists (self-signup)
// ---------------------------------------------------------------------------
interface CachedOtp {
  hash: string;
  attempts: number;
}

export async function issuePlatformOtp(purpose: OtpPurpose, destination: string): Promise<string> {
  const code = generateOtpCode();
  await container.cache.set<CachedOtp>(
    `otp:${purpose}:${destination}`,
    { hash: hashOtp(purpose, destination, code), attempts: 0 },
    OTP_TTL_MINUTES * 60
  );
  return code;
}

export async function consumePlatformOtp(purpose: OtpPurpose, destination: string, code: string): Promise<void> {
  const key = `otp:${purpose}:${destination}`;
  const entry = await container.cache.get<CachedOtp>(key);
  if (!entry) throw new Error("The verification code is invalid or has expired");
  if (entry.attempts >= MAX_ATTEMPTS) {
    await container.cache.del(key);
    throw new Error("Too many attempts. Request a new code.");
  }
  const ok = /^\d{6}$/.test(String(code || "")) && safeEqualHex(entry.hash, hashOtp(purpose, destination, String(code)));
  if (!ok) {
    await container.cache.set(key, { ...entry, attempts: entry.attempts + 1 }, OTP_TTL_MINUTES * 60);
    throw new Error("The verification code is invalid or has expired");
  }
  await container.cache.del(key);
}

/** Cloudflare Turnstile verification (skipped when TURNSTILE_SECRET_KEY is not configured). */
export async function verifyTurnstile(token: string | undefined, ip?: string | null): Promise<boolean> {
  const secret = container.config.auth.turnstileSecret;
  if (!secret) return true;
  if (!token) return false;
  try {
    const body = new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) });
    const res = await (globalThis as any).fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    const json = await res.json();
    return json?.success === true;
  } catch {
    return false;
  }
}
