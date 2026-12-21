# Authentication, Tenant Billing & Governance

> 20 endpoints · All require tenant context (`x-tenant-id` in dev or subdomain `Host` in prod). See [Docs Home](../README.md).

## 02 - Auth & Invitations (`/api/v1/auth`)

Remains reachable even when the tenant subscription is `past_due`.

| Method | Path | Auth / Permission | Body / Notes |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/login` | `tenant_public` (30/60s) | `{ email, password }`. Sets cookies and returns `data.token` + `data.refreshToken`. Locks 15m after 10 failures (`423`). |
| `POST` | `/api/v1/auth/register` | `tenant_public` (20/60s) | `{ invitationToken, password }` (min 6 chars). Single-use signed token from `/auth/invitations`. |
| `POST` | `/api/v1/auth/forgot-password` | `tenant_public` (5/15m) | `{ identifier }` (email or BD mobile). Always returns generic success. |
| `POST` | `/api/v1/auth/reset-password` | `tenant_public` (10/15m) | `{ identifier, code, newPassword }` (min 8 chars, letters + numbers). Revokes all refresh tokens. |
| `POST` | `/api/v1/auth/refresh` | `tenant_public` | `{ refreshToken }` (or `refresh_token` cookie). Rotates token pair. |
| `POST` | `/api/v1/auth/logout` | `tenant_public` | `{ refreshToken? }` (or cookie). Revokes refresh token and clears cookies. |
| `GET` | `/api/v1/auth/me` | `tenant` (self) | Returns caller identity, role, tenantId, and linked profile. |
| `POST` | `/api/v1/auth/change-password` | `tenant` (self) | `{ currentPassword, newPassword }` (min 8 chars, letters + numbers). Revokes all refresh tokens. |
| `PUT` | `/api/v1/auth/credentials` | `tenant` (self) | `{ currentPassword?, newEmail?, newPassword?, firstName?, lastName? }`. `currentPassword` required for email/password changes. |
| `POST` | `/api/v1/auth/invitations` | `users:invite` | `{ email, role, referenceId, name, ttlHours? }`. Returns `invitationId`, raw `token`, `expiresAt` (`201`). |
| `DELETE` | `/api/v1/auth/invitations/:id` | `users:invite` | Revokes an unused invitation. |

## 04 - Tenant Billing (`/api/v1/billing`)

Restricted to `admin` / `superadmin` roles. Remains reachable when `past_due`.

| Method | Path | Permission | Body / Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/billing/overview` | `billing:subscription:manage` | Current plan, status, trial/period end, payment wallets/banks/QR, and past submissions. |
| `POST` | `/api/v1/billing/payments` | `billing:subscription:manage` | `{ planCode, months, amountBdt, method, trxId, senderNumber?, note? }` (`201`). `months` in `[1, 3, 6, 12]`; `method` is wallet/bank ID (e.g. `wallet-bkash-primary`). |

## 21 - Governance & Org Admins (`/api/v1/governance`)

`GET /governance/*` remains reachable when `past_due`.

| Method | Path | Permission | Body / Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/governance/my-config` | `tenant` (self) | Caller's role, permissions, feature flags, grading scheme. Includes full `rolePermissions`, `securitySettings`, and `permissionCatalog` if caller has `users:manage`. |
| `PUT` | `/api/v1/governance/config` | `users:manage` | `{ customDomain?, featureFlags?, rolePermissions?, securitySettings?, gradingScheme? }`. |
| `POST` | `/api/v1/governance/provider-credentials` | `users:manage` | `{ capability: "sms" \| "payment", providerCode, secrets: {...} }`. Stored envelope-encrypted; never returned in JSON. |
| `GET` | `/api/v1/governance/admins` | `users:manage` | Lists Organization SuperAdmin and Admin accounts. |
| `POST` | `/api/v1/governance/admins` | `users:manage` (`superadmin` only) | `{ firstName, lastName, email, password, role: "admin" \| "superadmin", phone?, position?, department? }` (`201`). |
| `PUT` | `/api/v1/governance/admins/:userId` | `users:manage` (`superadmin` only) | `{ email?, password?, firstName?, lastName?, phone?, position?, role?, isActive? }`. |
| `DELETE` | `/api/v1/governance/admins/:userId` | `users:manage` (`superadmin` only) | Removes an admin account. |
