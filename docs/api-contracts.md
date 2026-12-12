# HostelHub — API Contracts (Phase 0 outline)

| Field | Value |
|---|---|
| Status | **DRAFT v3 — updated with your 2026-10-17 decisions; no endpoint is implemented.** |
| Base path | `/api/v1` **[STATED]** |
| Legend | **[PROPOSED]** unless stated. Roles: **SA** Super Admin, **OW** Owner, **ST** Staff (permission-gated), **SD** Student. Gate class: `public`, `billing` (view history, withdraw, support), `billing_write` (submit a **new** subscription payment), `read`, `write`, `collect` (record a resident fee payment against an existing due — also allowed while `expired`, [DECIDED Q-09b]), `export` (see [business-rules §7](business-rules.md)). Per-item approval status: [decision-register.md](decision-register.md). |

## 1. Conventions

**Transport/format:** JSON over HTTPS. `Content-Type: application/json`. Request bodies have a size limit; unknown fields are **stripped** (so clients cannot set `tenantId`, `role`, `status`, `amount`, `price`).

**Auth:** `Authorization: Bearer <accessToken>`; refresh via `HttpOnly` cookie (A-04). The tenant is derived from the token/session, never from path or body. For `role = student` the **`residentId` is resolved server-side** from the linked resident record ([business-rules §13.2](business-rules.md)); no student endpoint accepts a resident id.

**Success envelope**
```json
{ "data": { }, "meta": { "requestId": "..." } }
```
**List envelope**
```json
{ "data": [ ], "meta": { "page": 1, "pageSize": 20, "total": 134, "requestId": "..." } }
```
**Error envelope** (no stack traces, no internals)
```json
{ "error": { "code": "VALIDATION_FAILED", "message": "Human readable", "details": [ { "path": "reference", "issue": "required" } ], "requestId": "..." } }
```

**Pagination/filtering:** `?page=&pageSize=` (max pageSize enforced), `sort`, whitelisted filters. No unbounded lists (NFR-PRF-01).

**Idempotency:** `Idempotency-Key` header on money-affecting POSTs (fee payments, subscription payment submit). Same key + same body ⇒ same result; same key + different body ⇒ `409 IDEMPOTENCY_KEY_REUSED`.

**Concurrency:** resources that can be edited concurrently expose `version`; updates send `If-Match`/`version`; mismatch ⇒ `409 VERSION_CONFLICT`.

**Rate limits:** stricter buckets on login, OTP send/verify, password reset, payment submission, file upload. `429` with `Retry-After`.

**Dates/money:** ISO-8601 UTC timestamps; money as integer paisa with `currency: "PKR"`.

**Not found vs forbidden:** foreign-tenant resources return `404 NOT_FOUND` (BR-TEN-03).

### Error codes (initial)
`VALIDATION_FAILED` (400) · `UNAUTHENTICATED` (401) · `FORBIDDEN` (403) · `NOT_FOUND` (404) · `CONFLICT` (409) · `VERSION_CONFLICT` (409) · `IDEMPOTENCY_KEY_REUSED` (409) · `PLAN_LIMIT_REACHED` (409) · `SUBSCRIPTION_RESTRICTED` (403; `details.reason` is one of `TRIAL_NOT_STARTED`, `EXPIRED`, `SUSPENDED`) · `VERIFICATION_REQUIRED` (403) · `DUPLICATE_REFERENCE` (409) · `PAYMENT_ALREADY_DECIDED` (409) · `PENDING_PAYMENT_EXISTS` (409) · `PAYLOAD_TOO_LARGE` (413) · `UNSUPPORTED_MEDIA` (415) · `RATE_LIMITED` (429) · `AMOUNT_BELOW_EXPECTED` (409) · `NOT_IMPLEMENTED` (501) · `INTERNAL` (500) · `PROVIDER_NOT_CONFIGURED` (503)

## 2. Endpoint outline

### 2.1 Auth & identity (`identity`)
| Method | Path | Roles | Gate | Notes |
|---|---|---|---|---|
| POST | `/auth/register-owner` | public | public | Creates user + tenant. From Phase 4 it also creates the subscription in state `trial_pending` — the trial does **not** start at registration **[DECIDED]**. Body excludes tenant/role/plan state. |
| POST | `/auth/login` | public | public | Generic failure message; lockout/backoff |
| POST | `/auth/refresh` | cookie | public | Rotates refresh token; CSRF header required |
| POST | `/auth/logout` | any | public | Revokes session |
| POST | `/auth/password/forgot` · `/auth/password/reset` | public | public | Single-use hashed token |
| POST | `/auth/accept-invite` | public | public | Staff/student account activation. Token is single-use/hashed/expiring; for students the resident is bound **server-side** from the invitation (BR-STU-07/08). Super Admin accounts are **not** creatable via any API (A-29). |
| GET | `/me` | any | read | Own profile + effective subscription summary |
| PATCH | `/me` | any | write* | Whitelisted fields only (*profile edits allowed per matrix) |
| POST | `/me/verify/email/send` · `/me/verify/email/confirm` | any | billing | `send` returns `deliveryStatus` (`accepted_by_provider` \| `simulated_test_only` in dev/test), never "delivered" (BR-VER-07). `confirm` re-evaluates trial start: response includes `trial {state, started, reasonCode?}` |
| POST | `/me/verify/phone/send` · `/me/verify/phone/confirm` | any | billing | `503 PROVIDER_NOT_CONFIGURED` if no configured provider in production; same `deliveryStatus` rule; `confirm` re-evaluates trial start. When both required verifications are complete **and** eligibility checks succeed the subscription moves `trial_pending → trialing` (audited); otherwise it stays `trial_pending` with a `reasonCode` such as `TRIAL_INELIGIBLE` |

### 2.2 Tenant & branches (`tenants`)
| Method | Path | Roles | Gate | Notes |
|---|---|---|---|---|
| GET/PATCH | `/tenant` | OW | read/write | Own tenant profile |
| POST | `/tenant/hostel-verification/request` | OW | write | Submits for review (Q-02) |
| GET | `/branches` | OW, ST | read | ST: assigned only |
| POST | `/branches` | OW | write | `409 PLAN_LIMIT_REACHED` (trial: 1) |
| GET/PATCH | `/branches/{id}` | OW (ST read) | read/write | |
| POST · DELETE | `/tenant/support-access-grants` | OW | billing | Owner grants/revokes a **read-only, time-boxed** support grant (A-10); audited |

### 2.3 Staff (`staff`)
| Method | Path | Roles | Gate | Notes |
|---|---|---|---|---|
| GET | `/staff` | OW | read | |
| POST | `/staff/invitations` | OW | write | Branch + permission set; expiring single-use token |
| DELETE | `/staff/invitations/{id}` | OW | write | Revoke |
| PATCH | `/staff/{id}` | OW | write | Permissions/branches/status; revokes sessions on disable |
| GET | `/permissions` | OW | read | Catalog of permission keys |

### 2.4 Subscription & billing (`subscriptions`) — owner side
| Method | Path | Roles | Gate | Notes |
|---|---|---|---|---|
| GET | `/billing/plans` | OW | billing | Active plans from config |
| GET | `/billing/subscription` | OW | billing | Effective state (six values), dates, grace end, limits, usage, `trial.eligibility` |
| GET | `/billing/payment-instructions` | OW | billing | From config: recipient name/number, how to pay, `reviewTarget {minBusinessDays, maxBusinessDays, displayText, guaranteed: false}`, and the "never share PIN/password/OTP" notice |
| GET | `/billing/payments/{id}/receipt` | OW | billing | Approved payments only; subscription payment receipt, PKR, not a tax invoice until LG-02 (Q-40, awaiting approval) |
| POST | `/billing/payments` | OW | billing_write | **Requires email+phone verified**; refused with `403 SUBSCRIPTION_RESTRICTED` while `suspended` (A-28); `paidAt` validated (not future, ≤ `maxPaymentAgeDays`, A-36); multipart or JSON + proof; `Idempotency-Key` |
| GET | `/billing/payments` · `/billing/payments/{id}` | OW | billing | Own history |
| POST | `/billing/payments/{id}/withdraw` | OW | billing | Only while `pending` |
| GET | `/billing/payments/{id}/proof` | OW, SA | billing | Authorized stream |
| POST | `/billing/support-requests` | OW | billing | Support path (Q-32) |
| POST | `/billing/exports` | OW | export | Tenant data export job (Q-11). **Delivered in Phase 9; returns `501 NOT_IMPLEMENTED` until then** |

**Example — submit payment**
```http
POST /api/v1/billing/payments
Idempotency-Key: 6f1c…
{
  "planCode": "monthly-basic",
  "reference": "EXAMPLE-REF-0001",
  "paidAt": "2026-10-16T09:30:00Z",
  "claimedAmountPaisa": 0,
  "proofFileId": "…optional"
}
```
Server ignores any status/amount authority; computes `expectedAmountPaisa` from the plan.
```json
201 { "data": { "id":"…","status":"pending","expectedAmountPaisa":0,"currency":"PKR",
                "message":"Awaiting review. Your access has not changed." } }
```
Errors: `403 VERIFICATION_REQUIRED` (email/phone), `403 SUBSCRIPTION_RESTRICTED` (suspended), `409 DUPLICATE_REFERENCE`, `409 PENDING_PAYMENT_EXISTS`, `400 VALIDATION_FAILED` (including `paidAt` in the future or too old).
(Values above are placeholders; no real prices are defined in this document.)

### 2.5 Super Admin (`admin`) — all under `/admin`
| Method | Path | Roles | Notes |
|---|---|---|---|
| GET | `/admin/tenants` · `/admin/tenants/{id}` | SA | Metadata/status only (A-10) |
| POST | `/admin/tenants/{id}/suspend` · `/unsuspend` | SA (`tenants.suspend`) | Reason required; audited |
| POST | `/admin/tenants/{id}/hostel-verification/decision` | SA (`hostel.verify`) | approve/reject + reason |
| GET/POST/PATCH | `/admin/plans`, `/admin/plans/{code}` | SA (`config.write`) | New version per edit |
| GET/PATCH | `/admin/config` | SA (`config.write`) | Validated; before/after audited |
| GET | `/admin/payments?status=pending` | SA (`payments.review`) | Review queue |
| GET | `/admin/payments/{id}` · `/proof` | SA | Authorized proof stream; access audited |
| POST | `/admin/payments/{id}/approve` | SA (`payments.review`) | Body: `verifiedAmountPaisa` (required, > 0), `reason?`. `verified < expected` → `409 AMOUNT_BELOW_EXPECTED` (reject instead); `verified > expected` stores `excessPaisa`, no credit (BR-PAY-10). Reviewer ≠ submitter. Atomic; `409 PAYMENT_ALREADY_DECIDED` |
| POST | `/admin/payments/{id}/reject` | SA (`payments.review`) | Body: `reason` required |
| GET | `/admin/audit-logs` | SA (`audit.read`) | Filters by tenant/actor/action/date; the read itself is audited (BR-SAD-07) |
| GET · POST | `/admin/support-requests` · `/{id}/answer` | SA | Billing/support path (Q-32) |
| GET | `/admin/subscriptions/{tenantId}` | SA | Dates, periods ledger |
| POST | `/admin/support-access/{tenantId}/request` | SA (`support.access`) | Requires an active owner grant; read-only, time-boxed (A-10) |

**Example — approve payment**
```http
POST /api/v1/admin/payments/{id}/approve
{ "verifiedAmountPaisa": 0, "reason": "Matched EasyPaisa statement entry" }
```
```json
200 { "data": { "paymentStatus":"approved",
                "subscription": { "state":"active", "currentPeriodEnd":"…" } } }
```
Second call ⇒ `409 PAYMENT_ALREADY_DECIDED`, no additional extension.

### 2.6 Hostel (`hostel`)
| Method | Path | Roles | Gate |
|---|---|---|---|
| GET/POST | `/branches/{branchId}/rooms` | OW, ST(`rooms.*`) | read/write |
| GET/PATCH/DELETE(soft) | `/rooms/{id}` | same | |
| GET/POST | `/rooms/{id}/beds` · PATCH `/beds/{id}` | same | |
| GET/POST | `/residents` | OW, ST(`residents.*`) | read/write (limit check) |
| GET/PATCH | `/residents/{id}` | same | |
| POST | `/residents/{id}/invite-portal` | OW, ST(`residents.write`) | write |
| GET/POST | `/residents/{id}/guardians` · PATCH/DELETE `/guardians/{id}` | same | |
| POST | `/bookings` | OW, ST(`bookings.write`) | write; double-booking ⇒ `409 CONFLICT` |
| POST | `/bookings/{id}/check-in` · `/check-out` | same | write; trial/plan active-resident limit ⇒ `409 PLAN_LIMIT_REACHED` |
| POST | `/bookings/{id}/cancel` | same | write |

### 2.7 Fees (`fees`) — resident fees only
| Method | Path | Roles | Gate | Notes |
|---|---|---|---|---|
| GET/POST/PATCH | `/fee-structures` | OW, ST(`fees.manage`) | | |
| POST | `/vouchers` · `/vouchers/generate` | OW, ST(`fees.manage`) | write | Draft creation / bulk by period |
| POST | `/vouchers/{id}/issue` | same | write | Immutable after |
| POST | `/vouchers/{id}/adjustments` | same | write | Reason required; audited |
| POST | `/vouchers/{id}/void` | same | write | Only when net payments = 0; reason; audited (A-32) |
| DELETE | `/vouchers/{id}` | same | write | Soft-discard a **draft** only (A-32) |
| GET | `/vouchers` · `/vouchers/{id}` | OW, ST(`fees.read`) | read | |
| GET | `/vouchers/{id}/pdf` | OW, ST(`fees.read`) | read | Authorized stream |
| POST | `/vouchers/{id}/payments` | OW, ST(`fees.collect`) | collect | `Idempotency-Key`; amount ≤ balance; voucher must be `issued`/`partially_paid`; allowed while `expired` and audited with the subscription state (BR-EXP-05); blocked while `suspended` and `trial_pending` |
| POST | `/payments/{id}/reverse` | OW, ST(`fees.manage`) | write / collect | Reason; audited. While `expired` only the Owner may reverse, and only payments recorded during expiry (Q-38 default) |
| GET | `/receipts/{id}` · `/receipts/{id}/pdf` | OW, ST(`fees.read`) | read | |
| GET/POST | `/expenses` · PATCH `/expenses/{id}` | OW, ST(`expenses.write`) | | |

### 2.8 Student portal — all under `/student` (principal must be role `student`; resident id from session)
| Method | Path | Gate | Notes |
|---|---|---|---|
| GET | `/student/me` · PATCH | read/write | Whitelisted profile fields |
| GET | `/student/balance` | read | Own total outstanding |
| GET | `/student/vouchers` · `/student/vouchers/{id}` | read | `issued`+ only |
| GET | `/student/vouchers/{id}/pdf` | read | Ownership re-checked |
| GET | `/student/receipts` · `/{id}` · `/{id}/pdf` | read | Own only |
| POST | `/student/complaints` | write | |
| GET | `/student/complaints` · `/{id}` | read | Public comments only |
| POST | `/student/complaints/{id}/withdraw` · `/reopen` · `/confirm-resolved` | write | State machine enforced |
| POST | `/student/complaints/{id}/comments` | write | |
| GET | `/student/notices` | read | Audience-filtered |
| POST | `/student/leave-requests` · GET list/detail · POST `/{id}/cancel` | write/read | |

**Student isolation contract.** (1) Every `/student/*` handler builds its filter from `{tenantId, residentId}` taken from the principal; no path/query/body field can widen it. (2) A `student` principal calling any staff/owner/admin route (e.g., `/residents/{id}`, `/vouchers/{id}`, `/receipts/{id}`, `/complaints/{id}`, `/leave-requests/{id}/decision`) receives `403 FORBIDDEN` by role metadata. (3) A student requesting another resident's id on `/student/*` receives `404 NOT_FOUND`. (4) Draft vouchers and internal complaint comments never appear in student responses.

### 2.9 Staff operations (`complaints`, `leave-visitors`, `notices`)
| Method | Path | Roles | Notes |
|---|---|---|---|
| GET | `/complaints` · `/complaints/{id}` | OW, ST(`complaints.read`) | Branch-scoped |
| POST | `/complaints/{id}/transition` | OW, ST(`complaints.manage`) | Body: `to`, `note`; invalid transition ⇒ `409 CONFLICT` |
| POST | `/complaints/{id}/assign` · `/comments` | same | `visibility: public\|internal` |
| GET | `/leave-requests` | OW, ST(`leave.review`) | |
| POST | `/leave-requests/{id}/decision` | same | approve/reject + reason |
| GET/POST | `/visitors` · POST `/visitors/{id}/check-out` | OW, ST(`visitors.manage`) | |
| GET/POST/PATCH | `/notices` · POST `/notices/{id}/publish` · `/archive` | OW, ST(`notices.publish`) | |
| GET | `/staff-portal/summary` | ST | Counts of assigned operations only |

### 2.10 Reports, notifications, files, ops
| Method | Path | Roles | Notes |
|---|---|---|---|
| GET | `/reports/{type}` | OW, ST(`reports.read`) | Types decided in Q-27 |
| GET | `/notifications` · POST `/notifications/{id}/read` | any | Own only |
| POST | `/files` | auth | Purpose-scoped upload with checks |
| GET | `/files/{id}` | auth | Authorized stream only |
| GET | `/healthz` · `/readyz` | public | No sensitive details |

## 3. Cross-cutting contract rules
1. Every route is registered with metadata `{roles, permission?, gate, audit?}`; boot fails otherwise.
2. No endpoint accepts `tenantId`, `role`, `subscriptionStatus`, `paymentStatus`, `price`, or authoritative `amount` as trusted input.
3. All state changes go through explicit action endpoints (`/approve`, `/issue`, `/transition`), not generic `PATCH status`.
4. Responses never include `passwordHash`, tokens, OTPs, internal notes (for students), or other tenants' data.
5. Every list is tenant-scoped, paginated, and filtered by branch/ownership as applicable.
6. OpenAPI document is generated from the shared zod contracts and checked in CI (Phase 1+).
7. Super Admin accounts and platform permissions are never creatable or editable through any API (bootstrap script only, A-29).
8. Endpoints whose phase has not shipped return `501 NOT_IMPLEMENTED`; they never return a fake success.

## 4. Availability by roadmap phase

| Phase | Endpoint groups |
|---|---|
| 1 | `/healthz`, `/readyz` only |
| 2 | `/auth/*` (except accept-invite for students), `/me`, `/me/verify/*` |
| 3 | `/auth/register-owner` (creates tenant), `/tenant`, `/branches`, `/staff/*`, `/permissions`, `/tenant/support-access-grants`, staff `accept-invite` |
| 4 | `/billing/*` (except exports; includes the subscription receipt if Q-40 is approved), `/files` (proof upload), `/admin/*`, `trial_pending` subscription wired into `register-owner`, trial start on verification |
| 5 | rooms, beds, residents, guardians, bookings, `/residents/{id}/invite-portal`, student `accept-invite` |
| 6 | fee structures, vouchers, payments (incl. `collect` class while expired), receipts, expenses, PDFs |
| 7 | `/student/*`, complaints, leave requests, notices |
| 8 | visitors, `/staff-portal/summary` |
| 9 | `/reports/*`, `/notifications/*`, `/billing/exports`, `/document-templates/*` (template editing, Q-40) |

## 4b. Document templates (Q-40, awaiting approval)
| Method | Path | Roles | Gate | Notes |
|---|---|---|---|---|
| GET · PUT | `/document-templates/{kind}` | OW | read / write | `kind` = `resident_voucher` or `resident_receipt`; editable text fields and optional logo only; PKR; no tax fields (LG-02) |
| GET · PUT | `/admin/document-templates/subscription-receipt` | SA (`config.write`) | — | Platform template for subscription receipts |

## 5. Open API questions
Status and recommended defaults: [decision-register.md](decision-register.md). Q-36/Q-37 (trial start details), Q-38 (expired-state operations), Q-40 (templates). Still shaping endpoints: Q-14 (student payment submission — default: none in v1), Q-18 (complaint fields), Q-19 (visitor pre-registration — default: none), Q-20 (notification preferences), Q-27 (report types), Q-32 (support path shape), Q-11 (export formats).
