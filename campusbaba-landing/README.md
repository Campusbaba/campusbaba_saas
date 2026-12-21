# CampusBaba landing page

Marketing site for CampusBaba. Built with Next.js 16 (App Router), Tailwind CSS v4, [Motion](https://motion.dev) (Framer Motion) and [Lenis](https://lenis.darkroom.engineering) smooth scrolling.

```bash
npm install
npm run dev      # http://localhost:3002
npm run build && npm start
```

## Configuration

Copy `.env.example` to `.env.local`:

| Variable | Purpose |
| --- | --- |
| `CAMPUSBABA_API_URL` | API used for live plans (`GET /public/plans`). Fetched on the server, revalidated hourly. |
| `NEXT_PUBLIC_APP_URL` | The CampusBaba web app. "Start free trial" goes to `/onboarding`, "Sign in" to `/login`. |

## Pricing data

Plans and trial length come from the API. If it can't be reached, the page uses `DEFAULT_PLANS` in
`src/lib/plans.ts`, which mirrors `DEFAULT_SAAS_PLANS` in
`campusBaba_api/src/application/services/PlatformSaasService.ts`. Keep the two in sync.
Pricing maths matches `BillingService.quote()`: a flat price, or the per-student fee × students.

## Brand assets

Everything lives in `public/brand/`. Where it's used:

- `campusbaba-logo.svg` / `campusbaba-logo-white.svg` — navbar and footer (`BrandLogo` in `src/components/ui/Logo.tsx`; it crops the 40px padding built into the files)
- `campusbaba-icon.svg` — dashboard and phone mockups, contact section, footer (`BrandIcon`)
- `favicon.ico`, `campusbaba-icon.svg`, `apple-touch-icon.png` — copied to `src/app/` as `favicon.ico`, `icon.svg`, `apple-icon.png` (Next picks them up automatically). Re-copy them if the files change.
- `campusbaba-icon-192.png` / `-512.png` — web app manifest (`src/app/manifest.ts`)
- `campusbaba-logo-white.png` — social share image (`src/app/opengraph-image.tsx`)

Brand colours are defined once in `src/app/globals.css` (`--color-brand`, `--color-brand-deep`, `--color-accent`, `--color-sun`, `--color-ink`).

## Structure

- `src/app/page.tsx` — loads plans, composes the sections
- `src/components/sections/*` — one file per section
- `src/components/ui/motion.tsx` — shared animation primitives (Reveal, AnimatedNumber, Magnetic, SpotlightCard, ScrollProgress…)
- `src/lib/i18n.tsx` — English / Bangla toggle (`t("English", "বাংলা")`)
- `src/app/api/contact/route.ts` — callback form endpoint. **TODO:** forward requests somewhere real; it only validates and logs today.

The dashboard and phone mockups use illustrative demo data, not real customers.
