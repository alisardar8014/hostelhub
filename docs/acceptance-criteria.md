# HostelHub — Acceptance Criteria (Phase 0)

| Field | Value |
|---|---|
| Status | **DRAFT v3 — measurable criteria updated with your 2026-10-17 decisions. Nothing here has been implemented or run.** |
| Format | Given / When / Then. Each criterion cites the requirement/rule it verifies. |
| Rule | A criterion is **met** only when an automated test (or a documented manual check for process controls) ran and passed. Results are recorded in the per-phase test report. |
| Placeholders | Where a value depends on an open question (`Q-*`) the criterion says so; do not implement until resolved. |

Test levels: **U** unit · **I** integration · **S** security · **E** end-to-end · **M** manual/process.

## 0. Execution status and decision dependencies

| Item | Value |
|---|---|
| Acceptance criteria defined | **160** (`AC-*` rows in sections 1–13, 15 and 16) |
| Criteria implemented as tests | **0** |
| Criteria executed | **0** |
| Criteria passed | **0** |
| Application code / test code that exists | **None** |

Status vocabulary: **Planned** → **Implemented** (test written) → **Executed-Passed** or **Executed-Failed** (only with a real runner result recorded in the phase test report). Today every criterion is **Planned**.

**Measurable means:** each criterion names its input state, the action, and an exact expected result (status code, error code, field value, row count or computed timestamp). Numeric values used (3-day grace, 14-day trial, 5 failures / 15 min, 7-day reopen window, 30-day payment age, 5 MB uploads, page size 20/100) are listed with their approval status in [decision-register.md](decision-register.md); they are recommended defaults until you approve them.

**Blocked by decision** — do not implement these criteria until the linked decision is approved or the recommended default is explicitly adopted:

| Criteria | Linked decisions |
|---|---|
| AC-AUTH-* | Q-30, A-13, A-23, A-34 (Q-07 is decided) |
| AC-TRL-*, AC-SUB-* | Q-03, Q-04, Q-05, Q-08, Q-36, Q-37, A-07, A-08, A-27 (Q-34 is decided) |
| AC-PAY-* | Q-25b, Q-26, Q-35, Q-40, A-18, A-24, A-26, A-28, A-36, A-38 (Q-25 is decided) |
| AC-EXP-* | Q-09, Q-10, Q-11, Q-38 (Q-09b is decided) |
| AC-TEN-*, AC-PRM-* | Q-01, Q-13 |
| AC-STU-* | Q-12, Q-14, A-30, A-37 |
| AC-FEE-* | Q-14, Q-15, Q-17, A-32, A-33 |
| AC-CMP-* | Q-18, A-35 |
| AC-FIL-* | Q-39, A-16 (Q-22 is decided) |
| AC-SAD-* | Q-10, A-29, A-31 |

Which phase implements and executes each criterion: [implementation-roadmap.md](implementation-roadmap.md) §2.

---

## 1. Identity and verification

| ID | Criterion | Verifies | Level |
|---|---|---|---|
| AC-AUTH-01 | **Given** valid credentials **When** a user logs in **Then** they receive an access token and a refresh cookie; password hash is never in any response. | FR-AUTH-01 | I |
| AC-AUTH-02 | **Given** a wrong password for an existing email and an unknown email **When** login is attempted **Then** both return the identical status code, body shape and message; **and** after 5 failed attempts for one account within 15 minutes (A-34, configurable) the next attempt is refused with `429`/locked until the window passes. | T-30, T-31 | S |
| AC-AUTH-03 | **Given** a used refresh token **When** it is presented again **Then** the whole session family is revoked. | T-34 | S |
| AC-AUTH-04 | **Given** a registered owner with unverified email **When** they submit a subscription payment **Then** 403 `VERIFICATION_REQUIRED` and no payment is created. | FR-AUTH-04, BR-VER-02 | I |
| AC-AUTH-05 | **Given** verified email but unverified phone **When** they submit a payment **Then** 403 `VERIFICATION_REQUIRED`. Same for the reverse. | BR-VER-02 | I |
| AC-AUTH-06 | **Given** an OTP **When** it is expired, reused, or attempts exceed the limit **Then** verification fails and no flag is set. | BR-VER-04 | I |
| AC-AUTH-07 | **Given** production mode with no email/SMS provider configured **When** verification is requested **Then** `503 PROVIDER_NOT_CONFIGURED`, no code is generated as "sent", and verification cannot succeed through any dev adapter. | BR-VER-05 | I |
| AC-AUTH-08 | **Given** a changed phone number **When** it is saved **Then** `phoneVerifiedAt` is cleared. | BR-VER-03 | I |
| AC-AUTH-09 | **Given** an owner **When** hostel verification status changes **Then** account verification and subscription state are unchanged (and vice versa). | FR-AUTH-05, BR-GEN-02 | I |

## 2. Trial and limits

| ID | Criterion | Verifies | Level |
|---|---|---|---|
| AC-TRL-01 | **Given** a new owner registers **When** the tenant is created **Then** the subscription exists in effective state `trial_pending` with `trialStartedAt = null` and `trialEndsAt = null`; the trial has **not** started. | BR-TRL-03 | I |
| AC-TRL-02 | **Given** trial config changed to other values **When** a trial **starts** after the change **Then** its limits snapshot uses the new values; a trial that started earlier keeps its snapshot. | BR-TRL-02/04 | I |
| AC-TRL-03 | **Given** a trial tenant with one branch **When** it creates a second branch **Then** 409 `PLAN_LIMIT_REACHED`; existing data unchanged. | BR-TRL-06 | I |
| AC-TRL-04 | **Given** a trial tenant at 20 active residents **When** a 21st check-in occurs **Then** 409 `PLAN_LIMIT_REACHED` ("active" = booking `checked_in`, enforced at check-in; Q-08 default). | BR-TRL-06 | I |
| AC-TRL-05 | **Given** two concurrent branch-creation requests at the limit **When** both run **Then** exactly one succeeds. | T-20 | I |
| AC-TRL-06 | **Given** `now == trialEndsAt` **When** the state is evaluated **Then** it is `expired`; at `trialEndsAt − 1 s` it is `trialing`. | T-21 | U |
| AC-TRL-07 | **Given** an expired trial **When** any code path attempts `expired → trialing` **Then** it is rejected. | BR-TRL-05 | U |

## 3. Subscription state machine

| ID | Criterion | Verifies | Level |
|---|---|---|---|
| AC-SUB-01 | State function returns exactly one of `trial_pending/trialing/active/grace/expired/suspended` for every combination of dates and flags (exhaustive table test). | BR-SUB-01 | U |
| AC-SUB-02 | **Given** `trialing` **When** a payment is approved **Then** `active` with a period created. | T2 | I |
| AC-SUB-03 | **Given** `active` and `now ≥ currentPeriodEnd` **Then** effective state is `grace` until `graceEndsAt`, then `expired`, without any job running. | T5/T7, BR-SUB-01 | U/I |
| AC-SUB-04 | **Given** grace days configured as 3 (default) **When** `currentPeriodEnd` is T **Then** `graceEndsAt = T + 3 × 24 h`; after changing config to 5, the **existing** period still ends grace at T + 3 days and the **next** period created uses 5 (A-27). | BR-EXP-03 | U |
| AC-SUB-05 | **Given** `grace` **When** payment approved **Then** `active`; the new `periodStart` equals the previous `currentPeriodEnd`, matching vector V6 in business-rules §5.5 exactly. | T6 | U/I |
| AC-SUB-06 | **Given** `expired` **When** payment approved **Then** `active`; data previously present is intact. | T8, BR-EXP-01 | I |
| AC-SUB-07 | **Given** any state **When** Super Admin suspends with a reason **Then** effective state `suspended` and an audit entry exists; **When** unsuspended **Then** state is recomputed from dates. | T9/T10 | I |
| AC-SUB-08 | All forbidden transitions in business-rules §5.3 are rejected with no state change. | BR §5.3 | U/I |
| AC-SUB-09 | No endpoint accepts `status`/`subscriptionStatus` from any client; supplying it is ignored. | NFR-SEC-02 | S |

## 4. Manual EasyPaisa payment workflow

| ID | Criterion | Verifies | Level |
|---|---|---|---|
| AC-PAY-01 | **Given** verified owner **When** submitting reference, payment time, optional proof **Then** payment is `pending`, `expectedAmountPaisa` is server-computed, and **effective subscription state is unchanged**. | FR-SUB-04/05, BR-PAY-02/04 | I |
| AC-PAY-02 | **Given** a pending payment **When** any tenant feature is used **Then** access equals what it was before submission (pending grants nothing). | FR-SUB-05, T-10 | I |
| AC-PAY-03 | **Given** a non-Super-Admin (owner, staff, student) **When** calling approve or reject **Then** 403 and no change. | FR-SUB-06 | S |
| AC-PAY-04 | **Given** Super Admin without `payments.review` **When** approving **Then** 403. | T-15 | S |
| AC-PAY-05 | **Given** an authorized Super Admin **When** approving **Then** the payment stores reviewer, timestamp, verified amount, reference, decision reason; a period is created; subscription dates update; audit log written — all in one transaction. | FR-SUB-06, BR-PAY-04/07 | I |
| AC-PAY-06 | **Given** an approved payment **When** approve is called again (sequentially) **Then** 409 `PAYMENT_ALREADY_DECIDED` and exactly one period exists. | FR-SUB-07, BR-PAY-06 | I |
| AC-PAY-07 | **Given** N parallel approve requests for one payment **Then** exactly one succeeds and `subscription_periods` contains one row for it. | T-11 | I |
| AC-PAY-08 | **Given** a failure after payment update but before period insert (fault injection) **Then** the transaction rolls back and payment stays `pending`. | BR-PAY-07 | I |
| AC-PAY-09 | **Given** rejection **Then** a non-empty reason is required; subscription unchanged; owner sees the reason; resubmission creates a new record. | BR-PAY-04 | I |
| AC-PAY-10 | **Given** a reference already `pending`/`approved` anywhere (case/space variations) **When** submitting **Then** 409 `DUPLICATE_REFERENCE`. (Rejected-reference resubmission: see AC-PAY-22.) | BR-PAY-08 | I |
| AC-PAY-11 | **Given** a pending payment for the tenant **When** submitting another **Then** 409 `PENDING_PAYMENT_EXISTS` (if A-24 approved). | BR-PAY-09 | I |
| AC-PAY-12 | **Given** a tampered body with `status:"approved"`, `amount`, or `tenantId` **Then** those fields are ignored/rejected. | NFR-SEC-02 | S |
| AC-PAY-13 | **Given** the payment form and logs **Then** no PIN/password/OTP field exists, the warning is displayed, and log capture with sentinel strings shows no payment form bodies or secrets. | FR-SUB-11, T-19/T-50 | S/M |
| AC-PAY-14 | **Given** `verifiedAmountPaisa < expectedAmountPaisa` **When** approving **Then** `409 AMOUNT_BELOW_EXPECTED` and the payment stays `pending` (Q-25b default). | BR-PAY-10 | I |
| AC-PAY-15 | **Given** subscription payments exist **When** viewing resident fee reports/APIs **Then** they never appear, and fee payments never appear in subscription views. | FR-SUB-12 | I |
| AC-PAY-16 | **Given** a payment proof **When** a user outside the tenant (or non-reviewer admin) requests it **Then** 404/403; reviewer access is audited. | T-44 | S |

## 5. Expiry and data access

| ID | Criterion | Verifies | Level |
|---|---|---|---|
| AC-EXP-01 | **Given** an `expired` tenant **When** the owner opens billing, payment history, and support **Then** allowed. | FR-SUB-10, BR-EXP-02 | I |
| AC-EXP-02 | **Given** `expired` **When** the owner reads residents/vouchers/reports **Then** read-only access works; any write **except the `collect` class (AC-EXP-09)** returns `SUBSCRIPTION_RESTRICTED`. Phase 4 asserts this on the routes that exist then (tenant, branches, staff, billing); every later phase adds its routes to the same matrix test. | §7 matrix | I |
| AC-EXP-03 | **Given** `expired` **When** the owner calls `POST /billing/exports` **Then** before Phase 9 the response is `501 NOT_IMPLEMENTED` with no side effects; from Phase 9 it is allowed, tenant-scoped, audited, and the download link expires (format per Q-11). | FR-SUB-10 | I |
| AC-EXP-04 | **Given** `expired` **When** a student views own vouchers/receipts/profile **Then** read-only works per matrix; new complaints/leave return `SUBSCRIPTION_RESTRICTED` (Q-09). Gate matrix unit-tested in Phase 4 with fixtures; end-to-end check in Phase 7. | §7 matrix | I |
| AC-EXP-05 | **Given** a tenant remains `expired` for a long time **Then** no job or process deletes or anonymizes tenant data (test: seed data, advance clock, run all jobs, assert row counts). | FR-SUB-09, T-59 | I |
| AC-EXP-06 | **Given** `grace` **Then** operations remain available and a banner/state is returned by `GET /me`. | BR-EXP-03 | I |
| AC-EXP-07 | **Given** `suspended` **Then** tenant roles other than owner-billing are blocked; data retained. | §7 matrix | I |
| AC-EXP-08 | **Given** any state **When** Super Admin requests tenant operational data without an active owner grant **Then** denied (A-10). | A-10 | S |

## 6. Tenant isolation

| ID | Criterion | Verifies | Level |
|---|---|---|---|
| AC-TEN-01 | **Given** tenant A resources and a token for tenant B **When** B calls **every** tenant-scoped route (generated from the route registry) with A's ids **Then** 404 (or 403) and no data in the body. | NFR-SEC-01, BR-TEN-08 | S |
| AC-TEN-02 | **Given** any create request containing `tenantId`/`branchId` of another tenant **Then** it is ignored/rejected; the created record carries the principal's tenant. | BR-TEN-01 | S |
| AC-TEN-03 | **Given** a repository call without tenant context **Then** it throws (fail closed). | BR-TEN-02 | U |
| AC-TEN-04 | **Given** reports/aggregations **Then** results contain only the caller's tenant rows (seeded with two tenants). | BR-TEN-06 | I |
| AC-TEN-05 | **Given** file keys and PDF endpoints **Then** foreign-tenant ids return 404; no public URLs exist. | BR-TEN-05 | S |
| AC-TEN-06 | **Given** an unscoped query in `platform/` **Then** it uses the `unscoped()` helper with a reason (lint rule). | Architecture §6 | U |

## 7. Permissions

| ID | Criterion | Verifies | Level |
|---|---|---|---|
| AC-PRM-01 | **Given** a role × route matrix **Then** each cell matches the documented permission (generated test). | FR-STF-02 | S |
| AC-PRM-02 | **Given** staff without `fees.collect` **When** recording a payment **Then** 403, even if the UI hides the button. | FR-STF-02 | I |
| AC-PRM-03 | **Given** staff assigned to branch X **When** accessing branch Y data **Then** 404/403. | FR-STF-03 | I |
| AC-PRM-04 | **Given** a staff member deactivated **Then** existing sessions stop working promptly (refresh fails; sensitive ops re-check). | FR-STF-04, T-08 | I |
| AC-PRM-05 | **Given** staff **When** trying to change own permissions/role **Then** 403. | T-06 | S |
| AC-PRM-06 | **Given** an invitation **When** reused, expired, or revoked **Then** it cannot be accepted. | FR-STF-01, T-37 | I |
| AC-PRM-07 | **Given** a route registered without metadata **Then** application boot fails. | Architecture §5 | U |

## 8. Hostel operations

| ID | Criterion | Verifies | Level |
|---|---|---|---|
| AC-HST-01 | **Given** a bed with a live booking **When** another booking for the bed is created (also concurrently) **Then** exactly one succeeds (DB constraint). | FR-HST-01 | I |
| AC-HST-02 | **Given** room capacity N **Then** more than N beds cannot be created. | FR-HST-01 | I |
| AC-HST-03 | **Given** a booking **When** check-in then check-out **Then** timestamps recorded and active-resident count updates. | FR-HST-03 | I |
| AC-HST-04 | **Given** a resident with guardians **Then** guardians are tenant-scoped and removable (soft-delete). | FR-HST-02 | I |

## 9. Fees, vouchers, payments, receipts

| ID | Criterion | Verifies | Level |
|---|---|---|---|
| AC-FEE-01 | **Given** a draft voucher **When** issued **Then** it gets a sequential branch number and lines become immutable; further line edits are rejected. | BR-FEE-01 | I |
| AC-FEE-02 | **Given** an issued voucher of total T **When** a partial payment P<T is recorded **Then** status `partially_paid`, balance T−P, one receipt created. | FR-FEE-03 | I |
| AC-FEE-03 | **Given** `partially_paid` **When** the remainder is paid **Then** status `paid`, balance 0. | §10 | I |
| AC-FEE-04 | **Given** overpayment attempt **Then** rejected (default; Q-17). | BR-FEE-03 | I |
| AC-FEE-05 | **Given** same `Idempotency-Key` retried **Then** one payment and one receipt exist. | BR-FEE-04 | I |
| AC-FEE-06 | **Given** a payment **When** corrected **Then** via reversal entry with reason; original row is unchanged; audit written. | BR-FEE-02 | I |
| AC-FEE-07 | **Given** voucher or receipt numbering under concurrency **Then** 100 concurrent issue calls on one branch yield 100 distinct, strictly increasing numbers; the counter increment is inside the same transaction, so a rolled-back issue leaves no gap. | A-17 | I |
| AC-FEE-08 | **Given** a voucher PDF request **Then** authorization is checked; PDF is rendered from the issued snapshot; user text is escaped. | BR-FEE-07, T-43 | I/S |
| AC-FEE-09 | **Given** a void request on a voucher with payments **Then** `409 CONFLICT` until net payments = 0; after reversing all payments the void succeeds (A-32). | §10 | I |
| AC-FEE-10 | **Given** adjustments **Then** reason and actor are stored and totals recalculated atomically. | BR-FEE-01 | I |

## 10. Student portal

| ID | Criterion | Verifies | Level |
|---|---|---|---|
| AC-STU-01 | **Given** a student **When** listing vouchers **Then** only their own `issued`+ vouchers are returned, never drafts or others'. | FR-STU-01, BR-FEE-06 | I |
| AC-STU-02 | **Given** a student **When** requesting another student's voucher/receipt/complaint id **Then** 404. | T-05 | S |
| AC-STU-03 | **Given** a student **When** downloading a voucher PDF **Then** the response is the correct PDF with private, no-store caching headers. | FR-STU-01 | I |
| AC-STU-04 | **Given** a student **Then** `GET /student/balance` equals the sum of balances on their open vouchers. | FR-STU-02 | I |
| AC-STU-05 | **Given** a student **Then** receipts list/detail return only own receipts. | FR-STU-03 | I |
| AC-STU-06 | **Given** a complaint with internal staff notes **When** the student fetches it **Then** only public comments and status history appear. | BR-CMP-02 | S |
| AC-STU-07 | **Given** profile PATCH with non-whitelisted fields (`roomId`, `status`, `cnic`) **Then** ignored/rejected. | BR-STU-03 | S |
| AC-STU-08 | **Given** notices with different audiences **Then** the student sees only those that target them. | FR-STU-05 | I |
| AC-STU-09 | **Given** a student **When** creating a leave request **Then** it is `pending`, visible to reviewers, cancellable by the student before decision. | FR-STU-06 | I |
| AC-STU-10 | **Given** the E2E scenario: student logs in → views voucher → downloads PDF → files complaint → sees status change **Then** all steps succeed in a real browser. | FR-STU-* | E |

## 11. Complaint lifecycle

| ID | Criterion | Verifies | Level |
|---|---|---|---|
| AC-CMP-01 | **Given** a new complaint **Then** status `submitted`, tenant/branch/resident are server-set, history entry written. | §11 | I |
| AC-CMP-02 | **Given** each allowed transition **Then** it succeeds and appends history `{from,to,actor,at,note}`; every disallowed transition returns 409 and changes nothing (exhaustive table test). | §11 | U/I |
| AC-CMP-03 | **Given** `resolved` **When** the student reopens within the window **Then** status returns to `assigned` and `reopenCount` increments; after the window (7 days default, A-35), 409. | §11 | I |
| AC-CMP-04 | **Given** rejection/resolution **Then** a note/reason is required. | §11 | I |
| AC-CMP-05 | **Given** assignment **Then** assignee must be staff with access to that branch. | §11 | I |
| AC-CMP-06 | **Given** XSS payloads in complaint text **Then** rendered inert in all UIs. | BR-CMP-04 | S/E |

## 12. Super Admin and configuration

| ID | Criterion | Verifies | Level |
|---|---|---|---|
| AC-SAD-01 | **Given** Super Admin **When** editing a plan **Then** a new version is created; existing subscriptions/payments keep their snapshot. | BR-PLN-03 | I |
| AC-SAD-02 | **Given** a config change (trial/grace/instructions) **Then** it is validated, takes effect per rules, and an audit entry has before/after and actor. | BR-CFG-01/02 | I |
| AC-SAD-03 | **Given** audit log viewer **Then** filters by tenant/actor/action/date work and entries cannot be edited or deleted via any API. | FR-SAD-04, T-54 | I/S |
| AC-SAD-04 | **Given** Super Admin lists tenants **Then** each shows account, hostel verification, and subscription state as three distinct fields. | BR-GEN-02 | I |
| AC-SAD-05 | **Given** the repo **Then** no real prices, account numbers, or secrets are present; `.env.example` has placeholders only. | NFR-SEC-05, BR-CFG-03 | S |

## 13. Cross-cutting and quality

| ID | Criterion | Verifies | Level |
|---|---|---|---|
| AC-GEN-01 | Every sensitive action in BR-AUD-01 produces exactly one audit entry with required fields and no secrets. | FR-AUD-01 | I |
| AC-GEN-02 | Error responses never contain stack traces, query text, or secrets. | T-56 | S |
| AC-GEN-03 | Money values are integers; non-integer inputs rejected. | A-02 | U |
| AC-GEN-04 | Lists are paginated with a capped page size. | NFR-PRF-01 | I |
| AC-GEN-05 | Migrations run `up` then `down` cleanly on a scratch database, in dry-run first. | NFR-DAT-02 | I |
| AC-GEN-06 | Mobile-width UI passes a defined smoke checklist on a low-end viewport profile. | NFR-USE-01 | E/M |

## 14. Definition of Done (every phase)
1. Scope matches the approved phase only; no work from later phases.
2. Code reviewed in small increments; changes were explained before editing.
3. Relevant acceptance criteria automated and **actually run**; exact commands and real outputs recorded in the test report.
4. Failing/skipped tests, security warnings, and incomplete items are listed in **Known Issues**, never hidden.
5. No fake success states, no fake payment verification, no real secrets or real prices committed.
6. Docs updated: requirements checklist, implementation status, test report, known issues, next steps.
7. The phase test report is generated from real runner output (AC-GEN-08); criteria are marked *executed* only when their mapped test appears in passing results.
8. Work stops; you review and approve before the next phase starts.

## 15. Criteria added in v2 (close gaps found during reconciliation)

| ID | Criterion | Verifies | Level |
|---|---|---|---|
| AC-SUB-10 | **Given** test vectors V1–V8 in business-rules §5.5 **When** period end, grace end and trial end are computed **Then** every value equals the table (to the second, Asia/Karachi), including the 31 Jan clamp (V2), leap day (V4) and trial boundary (V8). | BR §5.5 | U |
| AC-SUB-11 | **Given** an `active` period ending at E **When** a payment is approved before E **Then** the new `periodStart = E` (no gap, no overlap) and `currentPeriodEnd` is the end of the latest period (V5). | A-08 | I |
| AC-SUB-12 | **Given** a `trialing` tenant on trial day 5 **When** its first payment is approved **Then** `periodStart` is the approval instant and the remaining trial days no longer affect state. | A-08, T2 | I |
| AC-SUB-13 | **Given** two stacked periods **Then** plan limits come from the period covering `now`, and during grace from the period that just ended. | BR-PLN-06 | U |
| AC-PAY-17 | **Given** a `suspended` tenant **When** the owner POSTs `/billing/payments` **Then** `403 SUBSCRIPTION_RESTRICTED` and no payment record exists. | A-28 | I |
| AC-PAY-18 | **Given** `verifiedAmountPaisa > expectedAmountPaisa` **When** approved **Then** the payment is approved, `excessPaisa = verified − expected` is stored, and no credit or refund is created anywhere. | BR-PAY-10 | I |
| AC-PAY-19 | **Given** `paidAt` in the future or older than `maxPaymentAgeDays` (default 30) **When** submitting **Then** `400 VALIDATION_FAILED`. | BR-PAY-14, A-36 | I |
| AC-PAY-20 | **Given** a `pending` payment and the tenant is then suspended **When** the payment is approved **Then** the period is recorded and effective state **remains `suspended`**; after unsuspension state is derived from the new dates. | A-26 | I |
| AC-PAY-21 | **Given** the reviewer's user id equals the submitter's **When** approve/reject is called **Then** `403`. | BR-PAY-12, BR-SAD-04 | I |
| AC-PAY-22 | **Given** a rejected reference **When** the same tenant resubmits **Then** `201`; **When** a different tenant submits it **Then** `409 DUPLICATE_REFERENCE` and an audit flag exists. | BR-PAY-08 | I |
| AC-PAY-23 | **Given** the full billing/payment test run **Then** captured outbound traffic shows **zero** requests to EasyPaisa or any payment API (no integration exists; no fake verification). | BR-PAY-01 | S |
| AC-SAD-06 | **Given** a fresh database **When** the app boots and migrations run **Then** no Super Admin exists; the bootstrap script fails without env secrets; no default password works; no API creates or elevates a Super Admin. | A-29, BR-SAD-02 | S |
| AC-SAD-07 | **Given** a Super Admin holding only `audit.read` **When** calling approve, config, suspend, hostel-verification **Then** each is `403`; a matrix test proves each of the six keys gates only its own endpoints. | BR-SAD-01 | S |
| AC-SAD-08 | **Given** a Super Admin reads the audit log **Then** an `audit.read` entry exists with actor, filter and time. | BR-SAD-07 | I |
| AC-SAD-09 | **Given** no owner grant **When** a Super Admin requests tenant operational data **Then** `403`; **Given** an active grant **Then** access is read-only, ends at the grant's expiry, and each read is audited. | A-10, BR-SAD-03 | S |
| AC-PRM-08 | **Given** staff assigned to branches X and Y with permission P **Then** P works on X and Y and branch Z returns `404`. | BR-PRM-02/03 | I |
| AC-PRM-09 | **Given** a staff invitation or update with zero branches **Then** `400 VALIDATION_FAILED`. | BR-PRM-02 | I |
| AC-PRM-10 | **Given** staff holding only `residents.write` **When** they try `fees.collect`, change permissions, or invite staff **Then** each is `403`. | BR-PRM-04/05 | S |
| AC-TEN-07 | **Given** a tenant-B principal **When** creating a resident, room or booking with a `branchId` of tenant A **Then** `404` and nothing is created. | BR-TEN-01, A-01 | S |
| AC-TEN-08 | **Given** every branch-scoped collection **Then** each record stores `tenantId` and `branchId`, and the branch's tenant equals `tenantId` (invariant test). | A-01 | I |
| AC-STU-11 | **Given** a student token **When** calling `GET /residents/{id}`, `GET /vouchers/{id}`, `GET /receipts/{id}`, `GET /complaints/{id}`, `POST /complaints/{id}/transition`, `POST /leave-requests/{id}/decision`, `POST /vouchers/{id}/payments`, `GET /admin/payments` **Then** each returns `403` with no data. | BR §13.2 | S |
| AC-STU-12 | **Given** students A and B in one tenant **When** A requests B's voucher, receipt, complaint and leave-request ids under `/student/*` **Then** each of the four returns `404`. | BR-STU-02 | S |
| AC-STU-13 | **Given** a student token **When** `PATCH /student/me` includes `residentId`, `userId`, `tenantId`, `branchId`, `status`, `roomId` **Then** those fields are ignored/rejected and unchanged. | BR-STU-03 | S |
| AC-STU-14 | **Given** an invitation for resident R **When** accepted with a body naming resident S **Then** the account links to R only. | BR-STU-07/08, T-39 | S |
| AC-STU-15 | **Given** an invitation that is expired, revoked, used, or whose resident is already linked **When** accepted **Then** it is refused and no user is created or linked. | BR-STU-08 | I |
| AC-STU-16 | **Given** a checked-out resident **Then** the student can read vouchers/receipts/balance but complaint/leave creation is `403`; after the owner archives the resident, login fails and sessions are revoked. | BR-STU-11, A-37 | I |
| AC-STU-17 | **Given** a student of tenant A and ids from tenant B **Then** every `/student/*` read returns `404`. | BR-TEN-03 | S |
| AC-STU-18 | **Given** the route table **Then** no endpoint lets a student record or submit a fee payment or proof, and `POST /vouchers/{id}/payments` is `403` for students. | BR-FEE-12, Q-14 | S |
| AC-STU-19 | **Given** draft vouchers for a student **When** listing and fetching by id **Then** drafts are never returned (list excludes; id returns `404`). | BR-FEE-06 | I |
| AC-FEE-11 | **Given** a draft voucher **When** discarded **Then** `deletedAt` is set, it is excluded from lists and the row remains; discarding an issued voucher returns `409`. | A-32 | I |
| AC-FEE-12 | **Given** a payment reversal **Then** a new `fee_payments` row (`kind = reversal`) and a linked reversal receipt exist, the original payment and receipt are unchanged, and the voucher balance is restored in one transaction. | A-33 | I |
| AC-FEE-13 | **Given** recording a fee payment with a method label **Then** a stubbed network layer records zero outbound calls. | BR-FEE-11 | S |
| AC-GEN-07 | **Given** a route whose phase has not shipped (e.g., `POST /billing/exports` before Phase 9) **Then** `501 NOT_IMPLEMENTED` with no side effects. | API rule 8 | I |
| AC-GEN-08 | **Given** a phase test report **Then** pass/fail/skip counts and test names come from actual runner output, and a criterion counts as *executed* only if its mapped test appears in the passing results; failures and skips are listed. | NFR-TST-01 | M |
| AC-FIL-01 | **Given** no token **When** `GET /files/{id}` **Then** `401`; another tenant's file id returns `404`; no public file URL pattern exists. | BR-FIL-01 | S |
| AC-FIL-02 | **Given** an upload over the configured maximum (5 MB default), a disallowed type, or a magic-byte/extension mismatch **Then** `413`, `415`, `415` respectively and no file is stored. | A-16 | S |
| AC-FIL-03 | **Given** a Super Admin without `payments.review` **When** requesting a payment proof **Then** `403`; with it, `200` and an audit entry exists. | BR-FIL-02 | S |
| AC-FIL-04 | **Given** production mode with the local-disk `FileStore` configured **Then** the application refuses to start. | BR-FIL-04, A-13 | U |
| AC-FIL-05 | **Given** an expired tenant **When** all jobs run **Then** the file count is unchanged. | BR-FIL-03 | I |

## 16. Criteria added in v3 (your 2026-10-17 decisions)

| ID | Criterion | Verifies | Level |
|---|---|---|---|
| AC-TRL-08 | **Given** a `trial_pending` tenant **When** the required verifications (email and phone, Q-36 default) are both complete **and** eligibility succeeds **Then** state becomes `trialing`, `trialStartedAt` is that instant, `trialEndsAt = trialStartedAt + 14 × 24 h`, and a `trial.started` audit entry exists. | BR-TRL-03 | I |
| AC-TRL-09 | **Given** only the email (or only the phone) is verified **Then** state stays `trial_pending`, `trialStartedAt` is null, and operational routes return `403 SUBSCRIPTION_RESTRICTED` with `details.reason = TRIAL_NOT_STARTED`. | BR-TRL-03/10 | I |
| AC-TRL-10 | **Given** a verified email or phone already claimed by another tenant's trial **When** verification completes **Then** the tenant stays `trial_pending` with `reasonCode = TRIAL_INELIGIBLE`, a `trial.denied` audit entry exists, **no** `trial_claims` row is created, and the owner can still submit a payment (T2b). | BR-TRL-08 | I |
| AC-TRL-11 | **Given** two tenants whose owners verify the same email at the same time (20 parallel attempts) **Then** exactly one trial starts and exactly one `trial_claims` row exists for that email. | BR-TRL-08, T-24 | I |
| AC-TRL-12 | **Given** a tenant with branches, residents and files whose trial expires **When** time is advanced past `trialEndsAt` and all jobs run **Then** row counts are unchanged and the owner can still read the data. | BR-TRL-09 | I |
| AC-SUB-14 | **Given** a `trial_pending` tenant **When** a payment is approved **Then** state is `active` and `periodStart` is the approval instant (T2b). | A-08 | I |
| AC-AUTH-10 | **Given** a configured provider adapter that accepts a message **Then** `deliveryStatus = accepted_by_provider` and no response field or text says "delivered"; **Given** dev/test with no provider **Then** `simulated_test_only` and the in-memory outbox holds the message; **Given** production with no provider **Then** `503`. | BR-VER-07 | I |
| AC-AUTH-11 | **Given** a sentinel OTP in dev/test **Then** it appears in the test outbox only and never in captured logs. | BR-VER-05, T-50 | S |
| AC-EXP-09 | **Given** an `expired` tenant **When** the Owner, and separately staff holding `fees.collect`, record a payment (amount ≤ balance) against an `issued` voucher **Then** `201`, a receipt exists, and the audit entry has `subscriptionStateAtRecord = expired`; staff **without** `fees.collect` get `403`. | BR-EXP-05 | I |
| AC-EXP-10 | **Given** an `expired` tenant **When** creating a booking, checking in/out, issuing a voucher, adding an adjustment, or voiding **Then** each returns `SUBSCRIPTION_RESTRICTED`; a payment against a draft, fully paid, or non-existent voucher returns `4xx` and creates nothing. | BR-EXP-05 | I |
| AC-EXP-11 | **Given** a `suspended` tenant (and separately `trial_pending`) **When** recording a fee payment **Then** `SUBSCRIPTION_RESTRICTED`. | BR-EXP-06 | I |
| AC-EXP-12 | **Given** an `expired` tenant **When** reversing a payment **Then** only the Owner can, only for payments recorded during the expired period, with a reason and an audit entry; staff or older payments get `403`/`409` (Q-38 default). | Q-38 | I |
| AC-PAY-24 | **Given** the payment-instructions endpoint **Then** recipient name/number equal the configured values (no hard-coded value in source) and `reviewTarget` shows the configured business-day range, a "not a guarantee" text, and `guaranteed = false`. | BR-PAY-15 | I |
| AC-PAY-25 | **Given** an approved payment **When** the owner requests its receipt **Then** it shows number, plan, period, verified amount in PKR and the wording "payment confirmation, not a tax invoice"; for `pending` or `rejected` payments the request returns `404` (Q-40 default). | BR-PAY-17 | I |
| AC-PAY-26 | **Given** a pending payment older than the configured maximum review target (Mon–Fri Asia/Karachi, A-38) **When** the queue is listed **Then** it is flagged overdue, and after 10 further business days its status and the tenant's subscription state are unchanged (nothing is auto-approved or auto-rejected). | BR-PAY-15 | I |
| AC-GEN-09 | **Given** any request or response carrying money **Then** the currency is `PKR` and amounts are integer paisa; a request with another currency returns `400`. | BR-GEN-07 | I |
| AC-FIL-06 | **Given** four file kinds (payment proof, voucher PDF, receipt PDF, resident photo/document) and three callers (unauthenticated, a user from another tenant, another student) **Then** all 12 combinations are denied (`401`/`404`) and no public URL exists. | BR-FIL-01 | S |
| AC-SAD-10 | **Given** the source tree **Then** a scan finds no hard-coded price constants and seeds/tests use fixture values labelled fake; **When** Super Admin changes a plan price in configuration **Then** the next payment's `expectedAmountPaisa` reflects it without a code change. | BR-PLN-08, BR-CFG-04 | S |
