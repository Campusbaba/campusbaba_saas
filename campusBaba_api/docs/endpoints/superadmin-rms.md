# Platform (SuperAdmin RMS) Endpoints

> 53 endpoints mounted at `/api/v1/superadmin`. Uses `{{baseUrl}}` (no `x-tenant-id`). Rate-limited at **120 req / 60s** after the auth wall.
> Cookie auth (`superadmin_token`) requires `x-campusbaba-csrf: 1` on every `POST`, `PUT`, `PATCH`, or `DELETE`. Optional `Authorization: Bearer <token>` is also accepted.

## Auth & Account

| Method | Path | Auth / Permission | Body / Notes |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/superadmin/login` | Public (10/60s) | `{ email, password, otp? }`. Sets `httpOnly` `superadmin_token` cookie (omitted from JSON). |
| `POST` | `/api/v1/superadmin/logout` | Authenticated | Revokes session and clears cookie. |
| `GET` | `/api/v1/superadmin/me` | Authenticated | Profile, role, permissions, `restricted` flag. |
| `POST` | `/api/v1/superadmin/me/password` | Authenticated (10/5m) | `{ currentPassword, newPassword }`. Refreshes cookie. |
| `POST` | `/api/v1/superadmin/mfa/enroll` | Authenticated | Returns TOTP secret & `otpauth://` URI. |
| `POST` | `/api/v1/superadmin/mfa/verify` | Authenticated (10/5m) | `{ code }`. Enables MFA and refreshes cookie. |
| `POST` | `/api/v1/superadmin/mfa/disable` | Authenticated (5/5m) | `{ password, code }`. Disables MFA and clears cookie. |

## Platform Staff & Approvals

| Method | Path | Permission | Body / Query / Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/superadmin/staff` | `platform:staff:manage` | List all platform staff. |
| `POST` | `/api/v1/superadmin/staff` | `platform:staff:manage` | `{ name, email, role, password }` (`201`). `role`: `owner` \| `ops` \| `finance` \| `support` \| `sales` \| `readonly`. |
| `PUT` | `/api/v1/superadmin/staff/:id` | `platform:staff:manage` | `{ name?, role?, isActive?, resetPassword?, unlock? }`. |
| `DELETE` | `/api/v1/superadmin/staff/:id` | `platform:staff:manage` | Cannot remove self or last active `owner`. |
| `GET` | `/api/v1/superadmin/approvals` | `platform:tenants:read` | Query: `status?`. |
| `POST` | `/api/v1/superadmin/approvals/:id/decision` | `platform:tenants:purge:approve` | `{ decision: "approve" \| "reject", note? }`. Four-eyes: must be a different admin than requester. |

## Dashboard, Audit, Billing & Plans

| Method | Path | Permission | Body / Query / Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/superadmin/dashboard-stats` | `platform:dashboard:read` | Org counts, cross-tenant totals, MRR/ARR BI, per-org breakdown. |
| `GET` | `/api/v1/superadmin/audit-logs` | `platform:audit:read` | Query: `tenantId?`, `action?`, `limit?` (default 100). |
| `GET` | `/api/v1/superadmin/plans` | Public | Read-only listing of SaaS plans. |
| `POST` | `/api/v1/superadmin/plans` | `platform:plans:manage` | Upserts plan by `code`. Requires `code`, `name`, `priceBdt`. |
| `GET` | `/api/v1/superadmin/billing/settings` | `platform:billing:read` | Wallets, banks, QR data URLs, instructions, `trialDays`. |
| `PUT` | `/api/v1/superadmin/billing/settings` | `platform:billing:settings` | `{ wallets?, banks?, instructions?, trialDays?, supportPhone?, supportEmail? }` (`trialDays`: 0–90). |
| `GET` | `/api/v1/superadmin/billing/payments` | `platform:billing:read` | Query: `status?` (`pending` \| `approved` \| `rejected`). |
| `POST` | `/api/v1/superadmin/billing/payments/:id/approve` | `platform:billing:approve` | `{ note? }`. Activates/extends tenant subscription. |
| `POST` | `/api/v1/superadmin/billing/payments/:id/reject` | `platform:billing:approve` | `{ note? }`. Rejects submission. |

## Governance & RBAC

| Method | Path | Permission | Body / Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/superadmin/governance` | `platform:tenants:read` | Policy, global role matrix, permission catalog, plans, active drivers. |
| `PUT` | `/api/v1/superadmin/governance/policy` | `platform:governance:manage` | Partial `PlatformSecurityPolicy` (unknown keys ignored). |
| `PUT` | `/api/v1/superadmin/governance/rbac` | `platform:governance:manage` | `{ roleCode, permissions[], propagateToAllTenants? }`. |
| `GET` | `/api/v1/superadmin/governance/tenants/:tenantKey` | `platform:tenants:read` | Tenant governance config by subdomain slug. |
| `PUT` | `/api/v1/superadmin/governance/tenants/:tenantKey` | `platform:tenants:update` | `{ customDomain?, featureFlags?, rolePermissions?, securitySettings?, gradingScheme? }`. |

## Tenants & Tenant Admins

`:id` accepts either the tenant UUID or its subdomain slug.

| Method | Path | Permission | Body / Query / Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/superadmin/tenants` | `platform:tenants:read` | List all tenants. |
| `POST` | `/api/v1/superadmin/tenants` | `platform:tenants:provision` | `{ name, subdomain, billingPlan?, superAdminEmail, superAdminPassword, superAdminName?, startInTrial?, trialDays?, ...quotas }` (`201`). Also accepts `adminEmail`/`adminPassword`. |
| `GET` | `/api/v1/superadmin/tenants/:id/details` | `platform:tenants:read` | Tenant record, counts, revenue split, and RLS lists. |
| `PUT` | `/api/v1/superadmin/tenants/:id` | `platform:tenants:update` | Update `subscriptionStatus`, quotas (`-1` = unlimited), `billingPlan`, fee splits. |
| `POST` | `/api/v1/superadmin/tenants/:id/trial` | `platform:tenants:lifecycle` | `{ action: "extend" \| "expire" \| "restart" \| "activate", days? }`. |
| `POST` | `/api/v1/superadmin/tenants/:id/suspend` | `platform:tenants:lifecycle` | Blocks tenant access with `403`. |
| `POST` | `/api/v1/superadmin/tenants/:id/activate` | `platform:tenants:lifecycle` | Sets status to `active`. |
| `POST` | `/api/v1/superadmin/tenants/:id/export` | `platform:tenants:lifecycle` | Exports suspended tenant archive and starts retention hold. |
| `POST` | `/api/v1/superadmin/tenants/:id/impersonate` | `platform:impersonate:read` | `{ reason, mode?: "read" \| "write" }`. Returns 15m JWT. `write` also needs `platform:impersonate:write`. |
| `DELETE` | `/api/v1/superadmin/tenants/:id` | `platform:tenants:purge:request` | `{ force?, reason? }` (or query). Returns `202` with `approvalId`. |
| `POST` | `/api/v1/superadmin/tenants/:id/admins` | `platform:tenant_admins:manage` | `{ firstName, lastName, email, password, role?, phone?, position?, department? }` (`201`). |
| `PUT` | `/api/v1/superadmin/tenants/:id/admins/:userId` | `platform:tenant_admins:manage` | `{ email?, password?, firstName?, lastName?, phone?, position?, role?, isActive? }`. |
| `DELETE` | `/api/v1/superadmin/tenants/:id/admins/:userId` | `platform:tenant_admins:manage` | Removes tenant admin. |

## SaaS Ops, Support Inbox & Global Notices

| Method | Path | Permission | Body / Query / Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/superadmin/revenue` | `platform:billing:read` | Query: `from?` (`YYYY-MM-DD`). |
| `GET` | `/api/v1/superadmin/health` | `platform:tenants:read` | Tenant health scores sorted lowest-first. |
| `GET` | `/api/v1/superadmin/tenants/:id/onboarding` | `platform:tenants:read` | 9-step setup checklist for tenant. |
| `GET` | `/api/v1/superadmin/dunning` | `platform:billing:read` | Query: `withinDays?` (0–60, default 7). |
| `POST` | `/api/v1/superadmin/tenants/:id/dunning` | `platform:billing:approve` | Sends renewal reminder (24h throttle). |
| `POST` | `/api/v1/superadmin/tenants/:id/sms-credits` | `platform:billing:approve` | `{ delta, reason }` (`delta` non-zero int, `reason` min 5 chars). |
| `GET` | `/api/v1/superadmin/support/tickets` | `platform:support:manage` | Query: `status?`. |
| `GET` | `/api/v1/superadmin/support/tickets/:tenant/:ticketId` | `platform:support:manage` | Includes internal support notes. |
| `POST` | `/api/v1/superadmin/support/tickets/:tenant/:ticketId/reply` | `platform:support:manage` | `{ message, internal?, status?: "open" \| "pending_customer" \| "resolved" \| "closed" }`. |
| `GET` | `/api/v1/superadmin/notices` | `platform:dashboard:read` | List global notices. |
| `POST` | `/api/v1/superadmin/notices` | `platform:notices:manage` | `{ title, content, category?, targetAudience?, targetOrganizations?, priority?, status?, publishDate?, expiryDate? }` (`201`). |
| `PUT` | `/api/v1/superadmin/notices/:id` | `platform:notices:manage` | Update global notice. |
| `DELETE` | `/api/v1/superadmin/notices/:id` | `platform:notices:manage` | Delete global notice. |
