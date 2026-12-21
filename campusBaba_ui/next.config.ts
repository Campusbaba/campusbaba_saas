import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

function originOf(url: string | undefined, fallback: string) {
  try {
    return new URL(url || fallback).origin;
  } catch {
    return new URL(fallback).origin;
  }
}

const apiOrigin = originOf(
  process.env.NEXT_PUBLIC_API_URL,
  "https://campusbaba-saas.onrender.com/api/v1"
);
const TURNSTILE = "https://challenges.cloudflare.com";

/**
 * Security headers for every page.
 * The CSP pins where the app may connect (its own origin, the API, Cloudflare Turnstile), forbids
 * plugins, <base> hijacking, foreign form targets and framing by other sites. Inline scripts are
 * still allowed because Next.js bootstrap and the theme script are inline; moving to a per-request
 * nonce (proxy + dynamic rendering) is the next hardening step.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${TURNSTILE}${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${apiOrigin} ${TURNSTILE}${isDev ? " ws: http://localhost:* http://127.0.0.1:*" : ""}`,
  `frame-src 'self' blob: https: ${TURNSTILE}`,
  "media-src 'self' blob: https:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // Only upgrade when the API is served over TLS; otherwise a local `next start`
  // or an http-only API would have its requests rewritten to https and fail.
  ...(!isDev && apiOrigin.startsWith("https:") ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
