export const DEFAULT_API_URL = "https://campusbaba-saas.onrender.com/api/v1";

const SHARED_HOST_SUFFIXES = [
  ".vercel.app",
  ".onrender.com",
  ".netlify.app",
  ".pages.dev",
];

/**
 * Extracts the tenant subdomain ONLY when the host is a true tenant subdomain
 * (e.g. demo.campusbaba.com or demo.localhost) — never from shared PaaS domains
 * like my-app.vercel.app.
 */
export function extractTenantSubdomain(rawHost: string | undefined | null): string {
  if (!rawHost) return "";
  const host = rawHost.split(":")[0].trim().toLowerCase();
  if (!host || host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return "";
  if (SHARED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return "";

  const baseDomain = (process.env.NEXT_PUBLIC_BASE_DOMAIN || "campusbaba.com")
    .trim()
    .toLowerCase();
  if (host === baseDomain || host === `www.${baseDomain}`) return "";
  if (host.endsWith(`.${baseDomain}`)) {
    const sub = host.slice(0, -(baseDomain.length + 1));
    return sub && !sub.includes(".") && sub !== "www" ? sub : "";
  }
  if (host.endsWith(".localhost")) {
    const sub = host.slice(0, -".localhost".length);
    return sub && !sub.includes(".") && sub !== "www" ? sub : "";
  }
  const parts = host.split(".");
  return parts.length >= 3 && parts[0] !== "www" ? parts[0] : "";
}
