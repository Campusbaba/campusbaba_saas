# CampusBaba API Documentation

Reference documentation and Postman assets for the **CampusBaba SaaS API** (Express + TypeScript, PostgreSQL RLS / PGlite in dev, Zod validation, **423 mounted endpoints**).

## Guides

| Document | What it covers |
| :--- | :--- |
| [01 — Getting Started](01-getting-started.md) | Running locally (`PORT=5001`), base URLs, multi-tenancy (`Host` vs `x-tenant-id`), response/error format, pagination, subscription gate, and seeded dev accounts |
| [02 — Authentication & RBAC](02-authentication-and-rbac.md) | Tenant JWT/cookies, refresh rotation, invitation-only registration, SuperAdmin RMS cookie + CSRF + MFA, ABAC scoping, and default role-permission matrices |
| [03 — Postman Guide](03-postman-guide.md) | Importing the collection and environments, auto-captured variables, switching roles, cookie/CSRF setup, PDF/CSV downloads, and Newman CLI |
| [Master Endpoint Index](API_ENDPOINTS_INDEX.md) | Single searchable table of all 423 endpoints |

## Postman Files

- Collection (v2.1.0): [`../postman/CampusBaba_API.postman_collection.json`](../postman/CampusBaba_API.postman_collection.json)
- Environment: [`../postman/environments/CampusBaba_API.postman_environment.json`](../postman/environments/CampusBaba_API.postman_environment.json) (defaults to local `http://localhost:5001`, `tenantSlug: demo`; change `baseUrl`, `tenantBaseUrl`, and `tenantSlug` for subdomain/staging/production)
- Quick start: [`../postman/README.md`](../postman/README.md)

## Endpoint Reference by Module

| Folder | Endpoints | Reference File |
| :--- | :---: | :--- |
| 00 - System & Health | 2 | [`endpoints/system-and-public.md`](endpoints/system-and-public.md) |
| 01 - Public & Onboarding | 11 | [`endpoints/system-and-public.md`](endpoints/system-and-public.md) |
| 02 - Auth & Invitations | 11 | [`endpoints/auth-and-governance.md`](endpoints/auth-and-governance.md) |
| 03 - Platform (SuperAdmin RMS) | 53 | [`endpoints/superadmin-rms.md`](endpoints/superadmin-rms.md) |
| 04 - Tenant Billing | 2 | [`endpoints/auth-and-governance.md`](endpoints/auth-and-governance.md) |
| 05 - People & Directory | 24 | [`endpoints/core-erp.md`](endpoints/core-erp.md) |
| 06 - Core Academics & Schedule | 31 | [`endpoints/core-erp.md`](endpoints/core-erp.md) |
| 07 - Exams & Marks | 14 | [`endpoints/core-erp.md`](endpoints/core-erp.md) |
| 08 - Legacy Finance & Notices | 22 | [`endpoints/core-erp.md`](endpoints/core-erp.md) |
| 09 - Academics Structure & Promotion | 29 | [`endpoints/academics-and-admissions.md`](endpoints/academics-and-admissions.md) |
| 10 - Fees Engine & Online Payments | 31 | [`endpoints/fees-and-coaching.md`](endpoints/fees-and-coaching.md) |
| 11 - Admissions CRM | 13 | [`endpoints/academics-and-admissions.md`](endpoints/academics-and-admissions.md) |
| 12 - Coaching & Batches | 29 | [`endpoints/fees-and-coaching.md`](endpoints/fees-and-coaching.md) |
| 13 - HR & Payroll | 27 | [`endpoints/hr-comms-documents-imports.md`](endpoints/hr-comms-documents-imports.md) |
| 14 - Communications (SMS) | 12 | [`endpoints/hr-comms-documents-imports.md`](endpoints/hr-comms-documents-imports.md) |
| 15 - Documents & Certificates | 10 | [`endpoints/hr-comms-documents-imports.md`](endpoints/hr-comms-documents-imports.md) |
| 16 - Bulk Imports | 4 | [`endpoints/hr-comms-documents-imports.md`](endpoints/hr-comms-documents-imports.md) |
| 17 - Operations (Transport, Hostel, Library) | 39 | [`endpoints/operations-and-organization.md`](endpoints/operations-and-organization.md) |
| 18 - Organization & Support | 11 | [`endpoints/operations-and-organization.md`](endpoints/operations-and-organization.md) |
| 19 - Dashboard & Reports | 10 | [`endpoints/dashboard-reports-and-bd.md`](endpoints/dashboard-reports-and-bd.md) |
| 20 - Bangladesh Modules & Storage | 31 | [`endpoints/dashboard-reports-and-bd.md`](endpoints/dashboard-reports-and-bd.md) |
| 21 - Governance & Org Admins | 7 | [`endpoints/auth-and-governance.md`](endpoints/auth-and-governance.md) |
