/**
 * Checks whether an HTTP Origin matches any entry in `CORS_ALLOWED_ORIGINS`.
 * Supports exact origins (e.g. `https://app.example.com`) and explicit wildcard
 * subdomain entries (e.g. `https://*.vercel.app` or `https://campusbaba-*.vercel.app`).
 */
export function matchesOriginAllowlist(
  origin: string,
  allowlist: readonly string[]
): boolean {
  const normalized = origin.trim().replace(/\/$/, "");
  for (const rawEntry of allowlist) {
    const entry = rawEntry.trim().replace(/\/$/, "");
    if (!entry) continue;
    if (entry === normalized) return true;
    if (entry.includes("*")) {
      const escaped = entry
        .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, "[^/]+");
      if (new RegExp(`^${escaped}$`, "i").test(normalized)) {
        return true;
      }
    }
  }
  return false;
}
