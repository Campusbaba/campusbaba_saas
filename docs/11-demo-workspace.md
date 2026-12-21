# 11 — Demo workspace: sample data and reset

The `demo` workspace (`demo.campusbaba.com`) holds a realistic sample school that prospects and the team can freely change, then reset to the original state.

## What is in it

A Bangladeshi secondary school, Classes 6–10, with 12 months of history ending in the current month. It is generated fresh on every reset, so it never looks stale.

| Area | Sample data |
|---|---|
| Academics | 2 sessions (previous, current), 3 departments, 5 class levels and sections, 2 shifts, 10 subjects, 30 subject–teacher allocations, a full Saturday–Thursday routine (150 periods) |
| People | 150 students, 30 per class (1 transferred, 1 suspended), with their guardians; 9 teachers, 5 office staff and the organisation owner, on local salary levels |
| Fees | 5 fee heads, monthly structures per class (৳2,800–4,000 + ICT lab), late-fine rule, ~2,070 invoices (monthly + half-yearly/annual exam fees), ~1,870 receipts by cash/bKash/Nagad/bank/card, 2 students on a 50% scholarship, realistic arrears in every aging bucket, one voided duplicate receipt, legacy transport payments |
| Expenses | ~250 entries (economics of a viable school: ~24% operating margin, ~88% collection rate): salaries, rent, electricity (higher in summer), internet, water, security, maintenance, stationery, events; current-month items pending/approved and one rejected |
| Attendance | Last 30 school days (Fridays and 16 December off), ~92% average with a few chronic absentees; today partly marked; 10 days of staff attendance |
| Exams | Half-yearly and annual exams per subject, class tests, upcoming class test and SSC pre-test; ~1,900 published marks with GPA grades |
| Front office | 18 admission enquiries across every stage, with activities and follow-ups due |
| Coaching | 2 batches with enrolments and weekly schedules |
| Operations | 15 library books and 10 loans (some overdue), 2 transport routes with stops, vehicles and riders, 3 hostel rooms with residents |
| HR & comms | Leave types, 5 leave requests (approved/pending/rejected), salary structures for all staff, 7 notices (one draft), 4 SMS templates |

Nothing in the seed sends SMS or e-mail, or calls a payment gateway.

### Demo logins (password `password123`)

| Role | Email | Sees |
|---|---|---|
| Owner | superadmin@demo.campusbaba.com | everything, organisation admins |
| Admin | admin@demo.campusbaba.com (also admin@gmail.com) | everything |
| Teacher | teacher@demo.campusbaba.com | Classes 9–10 (Maths, Physics) and class teacher of Class 10 |
| Parent | parent@demo.campusbaba.com | two children: Tanvir (Class 10) and Raisa (Class 7) |
| Student | student@demo.campusbaba.com | Tanvir Ahmed, Class 10 |

## Resetting

| Who | Where |
|---|---|
| Admin / owner of the demo workspace | Banner at the top of the dashboard and *Setup & support* → **Reset demo data**, then type the workspace name |
| Platform staff | RMS → *Health* → **Demo workspaces** → **Reset demo data** |
| Automatic | `DEMO_AUTO_RESET_HOURS=24` resets every 24 hours (needs `JOBS_ENABLED=true`) |
| First start | When a demo workspace holds fewer than 5 students (the old login-only seed), the API fills it on startup |

A reset deletes the workspace's content, re-seeds it and writes it to the database (~14,000 rows) — about 15 seconds on local PGlite. Configuration is kept: roles, payment/SMS provider credentials, limits and the SMS credit ledger. Demo logins keep fixed ids, so people who are signed in stay signed in.

## Safety

* Only slugs in `DEMO_TENANTS` can be reset. Unset, that means `demo` outside production and **nothing** in production; set `DEMO_TENANTS=demo` explicitly to run a public demo in production.
* The tenant endpoint needs `settings:manage` (admins), an exact `confirm: "<slug>"` body, and is limited to 3 resets per 10 minutes. The platform endpoint needs `platform:tenants:lifecycle` and is limited to 5 per 10 minutes.
* Both are audited (`demo.reset`, `platform.demo_reset`).
* Concurrent resets of the same workspace share one run.

## API

| Method & path | Permission | Purpose |
|---|---|---|
| `GET /api/v1/demo/status` | `settings:manage` | `{ slug, isDemo, lastResetAt, autoResetHours, nextResetAt }` |
| `POST /api/v1/demo/reset` | `settings:manage` | Body `{ "confirm": "<slug>" }`; returns counts |
| `GET /api/v1/superadmin/demo-workspaces` | platform `tenants:read` | Demo workspaces and last reset |
| `POST /api/v1/superadmin/demo-workspaces/:slug/reset` | platform `tenants:lifecycle` | Reset one workspace |

Code: `campusBaba_api/src/seed/demoData.ts` (seed + reset), `src/routes/demoRoutes.ts`, `src/controllers/platformOpsController.ts`, the `demo-reset` job in `src/jobs/tenantJobs.ts`, the boot step in `src/config/database.ts`. Tests: `tests/demo.test.ts`.

## Fixed along the way

* The old seed wrote `STU-0001`, `TCH-0001`, … without advancing the counters, so the first record created afterwards got a duplicate code. All codes now come from the same sequences the screens use.
* Admissions funnel on the dashboard counted a non-existent stage (`applied`), and "follow-ups due" read a field that is never written (`nextFollowUpAt`); both now use the real lead stages and `followUpAt`.
