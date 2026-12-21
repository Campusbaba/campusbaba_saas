# 10 — UI revamp, finance analytics and security hardening

Status: implemented on the working tree (not yet committed) · Date: 19 Dec 2026
Applies to: `campusBaba_ui` (tenant app), `campusBaba_api` (analytics module + dependency fixes), `campusbaba-rms` (dependency fixes only)
Follows: [08 — fixed issues](08-fixed-issues-and-threat-remediation.md), [09 — module integration](09-module-integration.md)

## Contents

1. [Summary](#1-summary)
2. [Design system and themes](#2-design-system-and-themes)
3. [App shell: navigation, header, command palette](#3-app-shell)
4. [Component kit](#4-component-kit)
5. [Finance analytics API](#5-finance-analytics-api)
6. [Metric definitions](#6-metric-definitions)
7. [Pages that changed](#7-pages-that-changed)
8. [Calculation fixes in existing reports](#8-calculation-fixes-in-existing-reports)
9. [Security hardening](#9-security-hardening)
10. [Dependency changes](#10-dependency-changes)
11. [Verification](#11-verification)
12. [Operations notes](#12-operations-notes)
13. [Known limitations and follow-ups](#13-known-limitations-and-follow-ups)

---

## 1. Summary

| Area | Before | After |
|---|---|---|
| Theming | light / dark / system, hard-coded Tailwind palette classes in pages | 8 named themes (6 light, 2 dark) driven by CSS tokens; pages use semantic classes only |
| Shell | four copy-pasted sidebars, static menus | one config-driven, permission-aware sidebar; breadcrumb header; Ctrl/⌘+K command palette |
| Dashboards | client-side sums over paginated lists, decorative charts | server-side analytics endpoints; KPI cards with deltas and sparklines; business charts with empty states |
| Finance reporting | income = legacy `payments` only | income = fee receipts (counter + online) + legacy paid payments, everywhere |
| Exports | `xlsx` (known prototype-pollution / ReDoS advisories), CSV without formula guards | dependency-free CSV with BOM and formula-injection guard; PDF via jsPDF |
| Security headers | none from the UI | CSP, HSTS, frame-ancestors none, nosniff, referrer and permissions policies |
| `npm audit --omit=dev` | API: 1 critical, 4 high; UI: critical (solid-js/seroval via devtools); RMS: 1 critical, 6 high | 0 / 0 / 0 |

## 2. Design system and themes

### 2.1 Tokens

All colours come from CSS custom properties in `campusBaba_ui/src/app/globals.css` and are exposed to Tailwind v4 through `@theme inline`. Use these semantic classes instead of palette classes (`bg-emerald-50`, `text-red-600`, …):

| Purpose | Classes / variables |
|---|---|
| Surfaces | `bg-background`, `bg-card`, `bg-surface-2`, `bg-muted`, `border-border` |
| Brand | `bg-primary`, `text-primary`, `bg-primary-soft`, `text-primary-foreground` |
| Status | `text-success` / `bg-success-bg`, `text-warning` / `bg-warning-bg`, `text-danger` / `bg-danger-bg`, `text-info` / `bg-info-bg` |
| Charts | `var(--chart-1)` … `var(--chart-6)` (exported as `SERIES` from the kit) |
| Elevation | `shadow-[var(--shadow-card)]`, `shadow-[var(--shadow-raised)]` |
| Sidebar | `--sidebar`, `--sidebar-foreground`, `--sidebar-primary`, `--sidebar-muted`, … |

521 hard-coded palette classes across 34 files were mapped to these tokens. The only remaining literal colours are the login page's decorative status dot, two `bg-gray-900` overlays, and the QR-code colours in `RegisterUserModal` (the QR library needs hex).

### 2.2 Themes

| id | Name | Mode | Character |
|---|---|---|---|
| `indigo` | Indigo | light | Calm and professional (default) |
| `ocean` | Ocean | light | Bright, light sidebar |
| `emerald` | Emerald | light | Fresh green, forest sidebar |
| `violet` | Violet | light | Modern purple, light sidebar |
| `sunset` | Sunset | light | Warm orange, espresso sidebar |
| `rose` | Rose | light | Soft rose, light sidebar |
| `midnight` | Midnight | dark | Dark blue, easy on the eyes |
| `graphite` | Graphite | dark | Neutral dark with teal |

* Implementation: `next-themes` with `attribute="data-theme"`, `enableSystem={false}`; list in `src/lib/themes.ts`.
* Tailwind's `dark:` variant matches `[data-theme="midnight"]` and `[data-theme="graphite"]` (plus `.dark` for third-party components).
* Users pick a theme from the palette button in the header, the command palette, or *Display & preferences* (`ThemeGallery`). The choice is stored per browser in `localStorage["theme"]`.
* Old values are migrated once: `light` / `system` → `indigo`, `dark` → `midnight` (`LegacyThemeMigration` in `PreferencesProvider`).
* `useAppTheme()` returns `{ theme, setTheme, isDark }`; toasts and charts read `isDark` instead of comparing with `"dark"`.

**Adding a theme:** add a `[data-theme="<id>"] { … }` block in `globals.css` defining every token in the base block, add an entry to `APP_THEMES`, and — if it is dark — add it to the `@custom-variant dark` selector.

### 2.3 Other preferences kept

Density (comfortable / compact), reduced motion, high contrast, table page size, language (en / bn with Noto Sans Bengali), and print rules (sidebar, header and buttons hidden; cards un-shadowed).

## 3. App shell

| File | Role |
|---|---|
| `src/config/navigation.ts` | Single source of truth for every portal's menu: sections → items with `label`, `i18n` key, `href`, `icon`, optional `perms` (any-of) and `flag` (feature flag), search `keywords` |
| `src/components/shell/usePortalNav.ts` | Filters the config by `myPermissions` from `/governance/my-config` and the tenant's feature flags; superadmin sees everything |
| `src/components/layout/Sidebar.tsx` | `PortalSidebar({ role })`: sectioned, collapsible to icons, active item = longest matching `href`, user card in the footer. `AdminSidebar` etc. are one-line wrappers |
| `src/components/layout/Header.tsx` | Breadcrumb (section › page), search button, language toggle, theme popover, notices, account menu; optional `description` / `actions` props |
| `src/components/shell/CommandPalette.tsx` | Ctrl/⌘+K: jump to any page the user can see, switch theme or language |

Hiding a menu item is a convenience, not access control — every route is still enforced by the API's permission checks (423 routes, verified by `check-route-authz`).

## 4. Component kit

`src/components/kit/index.tsx` — use these for new pages so they look and behave the same:

| Component | Use |
|---|---|
| `PageBody` | Page container (max width 1600px, padding, enter animation) |
| `PageHeader` | Eyebrow, title, description, actions slot |
| `Panel` | Card with title, description and actions |
| `KpiCard` | Label, value, tone, icon, % delta (`deltaInverse` for costs), hint, sparkline, optional link, loading skeleton |
| `ChartTooltip` | Themed Recharts tooltip; `formatValue`, `formatLabel` |
| `Legend` | Compact legend chips (solid or dashed) |
| `EmptyState` | Icon, title, description, call to action |
| `Meter`, `Delta`, `Sparkline`, `StatusDot`, `SkeletonBlock` | Small building blocks |

Formatting helpers live in `src/lib/format.ts`: `taka`, `takaCompact` (K / L / Cr), `num` (en-IN grouping), `pct`, `monthLabel("YYYY-MM", withYear?)`, `dayLabel`, `greeting` (Asia/Dhaka).

`src/hooks/useHydrated.ts` returns `false` during prerender and hydration. Gate anything that depends on the visitor's clock (greetings, "today" labels) behind it — the dashboards are statically prerendered, so the build machine's time would otherwise be baked into the HTML and cause a hydration mismatch (React error #418).

Data tables (`DataTable`, `ResourceManager`) now have: a toolbar with record count, search, CSV / PDF / copy export, an empty state, page size from the user's preference, and (for `ResourceManager`) a confirm dialog before delete and URL-synced tabs (`?tab=`).

## 5. Finance analytics API

Module: `campusBaba_api/src/application/modules/analytics.ts`, routes in `src/routes/analyticsRoutes.ts`, mounted at `/api/v1/analytics` behind `authenticate`.

| Method & path | Permission | Returns |
|---|---|---|
| `GET /analytics/overview` | `DASHBOARD_ADMIN_READ` | People counts, attendance (today, 30-day average, trend), admissions funnel and conversion, a finance snapshot (6-month series, daily collections, aging), SMS credits, and actionable alerts |
| `GET /analytics/finance?months=12` | `REPORTS_FINANCIAL_READ` | KPIs, forecast, monthly series, aging, payment method mix, expense categories, dues by class, top defaulters, daily collections. `months` is clamped to 3–24 |

Both run inside the tenant's RLS context, so a tenant can only ever see its own figures. UI hooks: `useOverviewAnalytics()`, `useFinanceAnalytics(months)` in `src/hooks/useAnalytics.ts`; `useYearFinance(year)` in `src/hooks/useYearFinance.ts` maps the series onto a calendar year.

## 6. Metric definitions

All amounts are BDT. "Month" is the calendar month in Asia/Dhaka.

| Metric | Definition |
|---|---|
| **Billed** | Net amount of fee invoices issued in the month (after waivers/discounts), excluding void invoices |
| **Collected** | Non-void fee receipts in the month + legacy `payments` with status `paid` (by paid date) |
| **Expenses** | All expenses not `rejected`, by expense date. Salaries are recorded as expenses, so payroll is included — do not add it again |
| **Net** | Collected − Expenses |
| **Collection rate (month)** | Amount already paid on that month's invoices ÷ amount billed that month |
| **Collection rate (12 m)** | Paid on invoices of the last 12 months ÷ billed in those months |
| **Operating margin (12 m)** | (Collected − Expenses) ÷ Collected, last 12 months |
| **Outstanding** | Sum of open invoice balances |
| **Overdue / overdue share** | Balances past due date; ÷ outstanding |
| **Due in 7 days** | Balances with due date from yesterday to 7 days ahead |
| **Aging buckets** | Open balances by days past due: current, 1–30, 31–60, 61–90, 90+ |
| **DSO (days sales outstanding)** | Outstanding ÷ (billing of the last 90 days ÷ 90) — how many days of billing are sitting unpaid |
| **Waiver share (12 m)** | Waivers ÷ (net billed + waivers) |
| **Payroll share (12 m)** | Salary expenses ÷ all expenses |
| **Revenue per student / month** | Collected in the last 12 months ÷ months ÷ active students |
| **Defaulters** | Students with any open balance; share = ÷ active students |
| **Forecast (next month)** | Expected billing = this month's structure-generated invoices (or the 3-month average) × trailing 3-month collection rate, **plus** arrears recovery: 50% of 1–30-day dues, 30% of 31–60, 15% of 61–90, 5% of 90+. Expected expenses = 3-month average. Expected net = difference. The response includes the basis so the UI can explain it |
| **Projection (6 months, report page)** | Least-squares line through the last 12 *completed* months (the running month is excluded so a part month does not drag the trend down), plus a user-set uplift on income |

## 7. Pages that changed

* **Login** — split layout with brand panel; workspace field resolves the institution name live (`/public/tenant/:slug`, debounced, slug-validated) and locks on a tenant subdomain; show/hide password; caps-lock warning; demo accounts only when `NEXT_PUBLIC_SHOW_DEMO_CREDENTIALS` is set. Follows the user's theme.
* **Admin dashboard** — greeting and quick actions, alerts, four KPIs, revenue/collections/expenses chart, receivables aging, daily collections, attendance trend, admissions funnel, collection rate by billing month (green ≥ 85%, amber ≥ 60%, red below), today's classes, SMS balance.
* **Finance analytics** (`/admin/reports/finance`, new) — 6 / 12 / 24-month toggle, statement CSV, print; headline KPIs and six secondary metrics; income vs expenses; next-month forecast with basis; cumulative net cash; collection efficiency against an 85% target line; payment method mix; expense categories; aging; monthly statement with totals; dues by class; largest dues.
* **Reports index** — Finance analytics featured; cards are real links.
* **Income, Profit & expense, Projection, Enrollment** — standard header and kit; see §8 for the number fixes.
* **Expenses** — charts use theme colours and show empty states.
* **Teacher, parent, student dashboards** — rebuilt with the kit (KPIs, fee invoices with online payment, attendance chart, upcoming exams, recent results, today's schedule).
* **All 57 module pages** — consistent container, semantic colours, the new table toolbar.

## 8. Calculation fixes in existing reports

| Page | Problem | Fix |
|---|---|---|
| Income report | Counted only legacy `payments`, so fee receipts (counter and online) were missing and totals understated | Uses analytics `collected`; table splits *fee receipts* and *other payments* |
| Income report | Monthly average always ÷ 12, even in the middle of the year | ÷ months elapsed |
| Income report | "Best month: Jan ৳0" when nothing was collected | Shows "—" until there is income |
| Income report | — | Added same-period year-on-year change and "largest source" |
| Profit & expense | Income missing fee receipts; rejected expenses counted | Same definitions as analytics; added operating margin, loss-making month count, per-month margin column |
| Projection | Regression ran over Jan–Dec of the current year, so future months counted as ৳0 and pulled the trend down; same income gap | Fits the last 12 completed months from analytics; running month shown as actual-to-date; labels include the year |
| Expenses | "Last 6 months" chart took the last six *inserted* keys, not the last six calendar months, so months could be missing or out of order; rejected expenses counted | Fixed six-month window, oldest first, zero-filled; rejected excluded |
| Dashboard | Daily collections drew a meaningless ৳0–৳4 axis with no data; Y-axis labels clipped ("00%") | Empty state; recharts v3 tick selector fixed so ticks are 11px and fit |

For years older than the 24-month analytics window, the year-based reports fall back to what the browser can see (legacy payments, the expenses list) and say so in an info banner.

## 9. Security hardening

### 9.1 HTTP headers (`campusBaba_ui/next.config.ts`)

| Header | Value |
|---|---|
| Content-Security-Policy | `default-src 'self'`; scripts `'self' 'unsafe-inline'` + Cloudflare Turnstile (`'unsafe-eval'` in development only); `connect-src` self + the API origin + Turnstile; styles `'self' 'unsafe-inline'`; `img-src` / `media-src` self, data/blob, https; `frame-src` self, blob, https (document and PDF previews) + Turnstile; `worker-src` self, blob; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`; `upgrade-insecure-requests` only when the API URL is https |
| Strict-Transport-Security | `max-age=63072000; includeSubDomains; preload` (production) |
| X-Frame-Options | `DENY` |
| X-Content-Type-Options | `nosniff` |
| Referrer-Policy | `strict-origin-when-cross-origin` |
| Permissions-Policy | camera self (QR scanning), microphone / geolocation / payment off |
| Cross-Origin-Opener-Policy | `same-origin` |

`poweredByHeader` is off. The CSP's API origin is derived from `NEXT_PUBLIC_API_URL` at build time — rebuild the UI when the API host changes.

### 9.2 Application fixes

* CSV exports (tables, reports, statement) prefix cells starting with `= + - @ \t \r` to block spreadsheet formula injection, and quote/escape every cell.
* Temporary passwords in *Organisation admins* come from `crypto.getRandomValues` instead of `Math.random`.
* Production builds ship React Query Devtools as a no-op; the `@tanstack/react-devtools` package (which pulled in vulnerable `solid-js`/`seroval`) was removed.
* Public `payment-result` page sanitises `ref` to `[A-Za-z0-9_-]{0,64}` and renders query values as text only.
* Hard-coded demo branding removed from the login page; demo credentials hidden unless explicitly enabled.

### 9.3 Checks run

| Check | Result |
|---|---|
| Secrets in the tree (`sk_live`, AWS keys, private keys, JWTs, Slack/GitHub tokens) | none |
| Env files tracked by git (other than `.env.example`) | none |
| `dangerouslySetInnerHTML`, `eval`, `new Function` in app code | none |
| Tokens in `localStorage` | none (only the tenant slug) |
| Open redirects from query parameters | none |
| API error responses in production | message + `errorId` only; stack and message only when `NODE_ENV=development` |
| `npm audit --omit=dev` | API 0, UI 0, RMS 0 |

## 10. Dependency changes

### UI (`campusBaba_ui`)

| Change | Reason |
|---|---|
| `next` 16.1.6 → 16.5.3 | Security advisories in ≤ 16.4.4 |
| Removed `xlsx` | Unpatched advisories on npm; replaced with in-house CSV |
| Removed `jsonwebtoken`, `bcryptjs` (+ types) | Not used by the browser app |
| Removed `@tanstack/react-devtools` | Pulled in critical `solid-js` / `seroval` advisories |
| `npm audit fix` | Transitive patches |

### API (`campusBaba_api`)

| Change | Reason |
|---|---|
| `zod` 3.25 → 4.6.7 | GHSA-mrhx-c7xc-m3w5 (memory exhaustion on oversized constrained collections). Only `validateRequest` needed changes: `AnyZodObject` → `ZodType`, `error.errors` → `error.issues` |
| `overrides.qs: ^6.16.3` | Express 4 pins a `qs` with DoS advisories |
| `npm audit fix` | `body-parser`, `compression`, `morgan`, `proxy-addr`, `semver` patched |

### RMS (`campusbaba-rms`)

| Change | Reason |
|---|---|
| `next` 16.2.9 → 16.5.3, `npm audit fix` | Same advisories as the UI; also patched `axios`, `follow-redirects`, `postcss`, `sharp`, `nanoid` |
| `overrides.magic-string: ^0.30.21` | `npm audit fix` pulled `magic-string` 1.x, which is ESM-only and cannot be `require`d by Tailwind 4.3.5 on Node 20.15 (build failed). Remove the override once on Node ≥ 22.12 |

## 11. Verification

| Check | Result |
|---|---|
| API `tsc --noEmit` | clean |
| API `npm run verify:all` | RLS 74 tables ✓, boundaries ✓, route authz 423 routes ✓, legacy suite 32/32, new suite 47/47 |
| UI typecheck (src) | clean |
| UI `next build` | success (all routes) |
| RMS `tsc` and `next build` | success |
| Visual check (Playwright, production build) | login, admin dashboard, finance analytics, students, fees, expenses, all report pages in indigo, emerald, violet and midnight; no console errors after the fixes below |

Issues found by the visual check and fixed: CSP `upgrade-insecure-requests` broke http API calls on non-TLS deployments; hydration mismatch from time-dependent text; recharts v3 tick class rename (oversized, clipped axis labels).

## 12. Operations notes

* **Restart `next dev`** after pulling: the Next.js upgrade invalidates the dev server's generated types in `.next/dev`.
* **Rebuild the UI** whenever `NEXT_PUBLIC_API_URL` changes (it feeds the CSP).
* **Serve the UI over HTTPS in production.** HSTS and `upgrade-insecure-requests` assume it.
* **Node 20 reached end of life in April 2026.** Move to Node 22 LTS or 24; then the RMS `magic-string` override can go.
* Theme choice is per browser. Users who previously chose *Dark* land on Midnight automatically.

## 13. Known limitations and follow-ups

1. **CSP uses `'unsafe-inline'` for scripts.** Next.js injects inline bootstrap scripts; removing it needs per-request nonces from the proxy (middleware), which also makes every page dynamic. Recommended next step once caching trade-offs are agreed.
2. **Year reports beyond 24 months** fall back to legacy payments and the first page of the expenses list. A server-side yearly endpoint would make older years exact.
3. **Theme is not yet saved to the user profile**, so it does not follow the user across devices.
4. **Remaining translation gaps:** new labels on the analytics and report pages are English-only; Bangla keys should be added to `src/locales/bn.json`.
5. **`/public/tenant/:slug` exposes the institution name and subscription status** to anyone who knows the slug. That is needed for the login lookup, but consider dropping the status field from the public response.
6. **Charts were verified with an empty demo tenant.** Populated charts should get a visual pass with real data before release.
