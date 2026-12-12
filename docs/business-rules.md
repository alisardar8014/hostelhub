# HostelHub — Business Rules Specification (Phase 0)

| Field | Value |
|---|---|
| Status | **DRAFT v3 — updated with your 2026-10-17 decisions; awaiting final Phase 0 approval** |
| Legend | **[STATED]** = from the brief. **[DECIDED]** = approved by you in the 2026-10-17 decision message. **[PROPOSED]** = my proposal, needs approval. References `Q-*` / `A-*` point to [requirements.md](requirements.md) §6–7. |

Nothing in this document is final policy until you approve it. The approval status of every `Q-*`/`A-*` item is tracked in [decision-register.md](decision-register.md). Where the brief is silent, the rule is marked **[PROPOSED]** and linked to the question that needs your decision.

---

## 1. Principles

- **BR-GEN-01 [STATED]** Never trust `tenantId`, role, price, amount, payment status, or subscription status supplied by a client. The server derives each from the authenticated session, stored records, or configuration.
- **BR-GEN-02 [STATED]** Account verification, hostel verification, and subscription state are three independent attributes. Changing one never silently changes another.
- **BR-GEN-03 [STATED]** SaaS subscription payments (owner → platform) and hostel resident fee payments (student → hostel) use separate collections, endpoints, permissions, reports, and receipts.
- **BR-GEN-04 [STATED]** Plans, prices, trial limits, grace days, and payment instructions are configuration, not constants in code.
- **BR-GEN-05 [STATED]** Sensitive administrative and financial actions write an audit log entry.
- **BR-GEN-06 [PROPOSED, A-11]** Operational data is soft-deleted only. No application path hard-deletes tenant data.
- **BR-GEN-07** Currency is **PKR only** **[DECIDED, Q-29]**. Money is stored as integer paisa **[PROPOSED, A-02]**. Timestamps are UTC; dates shown in Asia/Karachi **[PROPOSED, A-03]**.

## 2. Verification rules

### 2.1 Account verification (per user)
- **BR-VER-01 [STATED]** Two independent flags: `emailVerifiedAt`, `phoneVerifiedAt`.
- **BR-VER-02 [STATED]** An owner **cannot submit a subscription payment** until both are set. Enforced in the backend payment-submission service, not just the UI.
- **BR-VER-03 [PROPOSED]** Changing email or phone clears that channel's verified flag and requires re-verification; subsequent payment submissions are blocked until re-verified. Already-pending payments are unaffected (Q-30 related).
- **BR-VER-04 [PROPOSED, A-23]** OTP/tokens are single-use, stored hashed, expire, and are attempt-limited. Resend is rate-limited. Defaults are configurable.
- **BR-VER-05 [DECIDED, Q-07; details A-13]** Email and SMS go through **provider-independent interfaces**. No credentials are invented. Verification can never succeed without a configured provider: in production with no provider, the send endpoints return `503 PROVIDER_NOT_CONFIGURED`. In development/test only, messages go to an **in-memory test outbox** read by tests; codes are **never written to logs** (security rule: no OTPs in logs).
- **BR-VER-06 [DECIDED, Q-34]** Verification **is** required before the trial starts (see BR-TRL-03). The exact set of required verifications is Q-36 (default: email and phone).
- **BR-VER-07 [DECIDED, Q-07]** The system never claims a message was sent or delivered unless a configured provider adapter accepted it. API responses report `deliveryStatus` as `accepted_by_provider` (never "delivered" in v1), `not_configured` (503), or `simulated_test_only` (development/test only, never in production).
- **BR-VER-08 [DECIDED]** Tenant (hostel) verification stays separate from account verification and from subscription status; none of the three changes another.

### 2.2 Tenant (hostel) verification (tenant level **[DECIDED, Q-01]**; process pending Q-02)
- **BR-VER-10 [STATED]** Tracked separately: `unverified → pending_review → verified | rejected`.
- **BR-VER-11 [PROPOSED]** Reviewed by an authorized Super Admin with a reason recorded on rejection.
- **BR-VER-12 [OPEN]** What hostel verification gates is undefined (Q-02). Until decided, it gates **nothing**; it is a badge/status only.

### 2.3 Subscription state
Separate; defined in §5.

## 3. Trial

- **BR-TRL-01 [STATED]** Default trial: **14 days**, **max 20 active residents**, **1 branch**.
- **BR-TRL-02 [STATED]** All three trial limits are configuration (`platform_config.trial`).
- **BR-TRL-03 [DECIDED, Q-34; details Q-36/Q-37]** The trial does **not** start at registration. It starts only after the required verification is complete (default: email **and** phone, Q-36) **and** the trial-eligibility checks succeed (Q-37). `trialStartedAt` is that instant and `trialEndsAt = trialStartedAt + trial.durationDays × 24 h`. Until then the tenant is `trial_pending`.
- **BR-TRL-04 [PROPOSED]** The trial limits are **snapshotted** onto the subscription **when the trial starts**, so later config changes don't retroactively change a running trial (Super Admin may explicitly adjust a tenant's snapshot, audited). While `trial_pending`, limits are read from the live trial configuration.
- **BR-TRL-05 [PROPOSED]** One trial per tenant; `expired → trialing` is forbidden.
- **BR-TRL-06 [PROPOSED]** Limits are enforced server-side at the moment of the creating action (create branch; check-in per the Q-08 default — reserved bookings do not count). Exceeding a limit returns `409 PLAN_LIMIT_REACHED` with the limit and a billing link. Existing data is never removed.
- **BR-TRL-07 [PROPOSED, Q-03, A-07]** Trial end → `expired` directly, with no grace. This is consistent with your rule that the 3-day grace applies to **paid** subscriptions; the explicit "the trial has no grace" wording still awaits your approval.
- **BR-TRL-08 [PROPOSED, Q-37]** Eligibility checks: one trial per tenant, per verified email (normalized) and per verified owner phone (normalized), platform-wide. Claims are stored in `trial_claims` with a unique constraint and evaluated atomically, so concurrent attempts yield at most one trial. Outcomes are audited (`trial.started`, `trial.denied` with a reason code). If a check fails the tenant stays `trial_pending`, is told the trial is unavailable, and may still subscribe. No manual override in v1.
- **BR-TRL-09 [DECIDED]** Trial expiry never deletes tenant or resident data (BR-EXP-01 applies to the trial as well).
- **BR-TRL-10 [PROPOSED, Q-36]** What a `trial_pending` tenant may do is defined in the §7 matrix (verify, complete onboarding with the first branch, view billing, contact support; no operational features).

## 4. Plans and billing

- **BR-PLN-01 [STATED]** Monthly and yearly plan intervals are supported.
- **BR-PLN-02 [STATED]** A plan has: code, name, interval (`monthly|yearly`), price (paisa), limits, active flag, version.
- **BR-PLN-03 [PROPOSED]** Plan edits create a new version; existing subscriptions and payments keep a **snapshot** of the plan/price they were purchased at.
- **BR-PLN-04 [PROPOSED]** The **expected amount** is computed server-side from the plan snapshot. The owner never sends the price as authoritative data.
- **BR-PLN-05 [PROPOSED default, Q-04]** Interval length is defined by the date rules in §5.5 (calendar month / calendar year in Asia/Karachi). A yearly discount is simply a different configured yearly price; actual prices and limits are **never** invented in these documents (Q-04b).
- **BR-PLN-06 [PROPOSED default, Q-06]** v1 has **no mid-term plan change, no proration, and no refunds**. The plan is chosen on each payment and applies from that period's start. Effective limits are those of the plan of the period covering `now` (during grace: the period that just ended). If a lower plan leaves the tenant above its limits, existing data is kept and only *new* additions are blocked (`PLAN_LIMIT_REACHED`).
- **BR-PLN-07 [DECIDED, Q-29; scope Q-40]** Currency is PKR. Invoice/receipt templates are configurable. **No tax rate is invented and no tax compliance is claimed**; tax and legally required invoice fields are launch decisions needing qualified local verification (LG-02). Until then subscription receipts state that they are payment confirmations, not tax invoices (Q-40 default).
- **BR-PLN-08 [DECIDED, Q-04b]** Subscription prices are configurable by Super Admin and are **never hard-coded** in source. Final commercial pricing must be approved before public launch (LG-01). Tests use clearly fake fixture values.

## 5. Subscription state machine

### 5.1 States **[PROPOSED names, STATED concepts]**

| State | Meaning | Stored/derived |
|---|---|---|
| `trial_pending` | Tenant registered; required verification and/or eligibility checks not yet satisfied; trial not started; never paid. Never expires by itself. | Derived (no trial start, no paid period) |
| `trialing` | Within trial window, never paid. | Derived from dates |
| `active` | Paid period currently running. | Derived from dates |
| `grace` | Paid period ended; within grace window (default 3 days). | Derived from dates |
| `expired` | Trial or grace ended without approved payment. Data retained; restricted access (§7). | Derived from dates |
| `suspended` | Super Admin hold (e.g., fraud/abuse). Overrides date-derived state. | Stored flag + reason |

**BR-SUB-01** The effective state is **computed from stored dates and the suspended flag at request time** (single function, used by one gate middleware), so correctness never depends on a cron job running on time. A scheduled job additionally persists transitions, writes audit/notification events, and sends reminders; it is idempotent.

**BR-SUB-02** Stored dates on `subscriptions`: `trialStartedAt` and `trialEndsAt` (both null until the trial starts), `currentPeriodStart`, `currentPeriodEnd`, `graceEndsAt = currentPeriodEnd + graceDaysSnapshot` (grace days are **snapshotted into each period when it is created** — A-27; later config changes never alter an existing period), plus `suspended { at, by, reason }`. The trial has no grace (A-07).

### 5.2 Allowed transitions

| # | From | To | Trigger | Actor | Notes |
|---|---|---|---|---|---|
| T1 | *(none)* | `trial_pending` | Tenant created | System | No trial yet (BR-TRL-03) |
| T1b | `trial_pending` | `trialing` | Required verification complete **and** eligibility checks succeed | System | One per tenant (BR-TRL-05, BR-TRL-08); sets `trialStartedAt` |
| T2b | `trial_pending` | `active` | Payment **approved** | Super Admin (via review) | For owners who verify but do not get a trial (e.g., ineligible). Period starts at **approval time** |
| T2 | `trialing` | `active` | Payment **approved** | Super Admin (via review) | Only way to become paid. Period starts at **approval time**; unused trial days are forfeited (A-08) |
| T3 | `trialing` | `expired` | `now ≥ trialEndsAt` | System (derived) | No grace for trial (A-07 / Q-03) |
| T4 | `active` | `active` | Renewal payment approved | Super Admin | New period starts at the **previous period end** (early renewals stack); see §5.5 |
| T5 | `active` | `grace` | `now ≥ currentPeriodEnd` | System (derived) | |
| T6 | `grace` | `active` | Payment approved | Super Admin | Per A-08 new period starts at old `currentPeriodEnd` |
| T7 | `grace` | `expired` | `now ≥ graceEndsAt` | System (derived) | |
| T8 | `expired` | `active` | Payment approved | Super Admin | New period starts at approval time (A-08) |
| T9 | `trial_pending`/`trialing`/`active`/`grace`/`expired` | `suspended` | Suspend action with reason | Super Admin | Audited |
| T10 | `suspended` | *date-derived state* | Lift suspension with reason | Super Admin | State recomputed from dates, not restored blindly |

### 5.3 Forbidden transitions (must be tested)
- Any transition caused by a **pending** or **rejected** payment.
- Any transition requested by an Owner/Staff/Student directly (no endpoint accepts a subscription status).
- `expired → trialing`, `active → trialing`, `grace → trialing`.
- `trialing → grace` (A-07).
- `trial_pending → trialing` without **both** required verification **and** successful eligibility checks.
- `trial_pending → expired` (it never expires by itself) and `* → trial_pending` for a tenant that has ever had a trial or paid period.
- Approving the same payment twice, or extending the subscription twice for one payment.
- Approval by anyone other than an authorized Super Admin.
- **[PROPOSED, A-28]** Submitting a **new** payment while `suspended`.
- **[PROPOSED, A-26]** Approval of an already-`pending` payment for a `suspended` tenant changes dates but **not** the `suspended` status.

### 5.4 Subscription payment states

| State | Meaning |
|---|---|
| `pending` | Submitted by owner; **grants nothing** (BR-PAY-02). |
| `approved` | Verified by Super Admin; period extended exactly once. Terminal. |
| `rejected` | Rejected with reason. Terminal. A new submission creates a new record. |
| `withdrawn` | Owner withdrew while pending. Terminal. **[PROPOSED]** |

Allowed: `pending → approved | rejected | withdrawn`. All others forbidden.

### 5.5 Period and date calculations **[PROPOSED defaults — Q-04, Q-05, A-08, A-27]**

These rules make the state machine testable. Nothing here sets a price.

**Rules**
1. All date arithmetic is done in **Asia/Karachi local time** (UTC+5, no daylight saving), then stored as UTC (A-03).
2. `trialStartedAt` = the instant required verification and eligibility checks are both satisfied (BR-TRL-03); `trialEndsAt = trialStartedAt + trial.durationDays × 24 h` (default 14 days).
3. **Monthly** period end = same day-of-month and local time in the next month; if that day does not exist, the **last day** of that month. **Yearly** = same date and time next year; 29 Feb → 28 Feb in a non-leap year.
4. `periodEnd` is **exclusive**. `graceEndsAt = periodEnd + graceDaysSnapshot × 24 h`.
5. Effective-state boundaries (all comparisons use `now` in UTC): `trial_pending` while no trial has started and no paid period exists · `trialing` while `now < trialEndsAt` · `active` while `now < currentPeriodEnd` · `grace` while `currentPeriodEnd ≤ now < graceEndsAt` · `expired` once `now ≥ graceEndsAt` (or `now ≥ trialEndsAt` for a never-paid tenant, A-07).
6. **Start of a new period** when a payment is approved:

| Effective state at approval | New `periodStart` |
|---|---|
| `trial_pending` | approval time |
| `trialing` | approval time (unused trial days forfeited) |
| `active` (early renewal) | previous `currentPeriodEnd` (periods stack; no cap in v1) |
| `grace` | previous `currentPeriodEnd` (days already elapsed in grace are consumed) |
| `expired` | approval time |
| `suspended` | per the underlying date-derived state; status remains `suspended` (A-26) |

7. `currentPeriodEnd` on the subscription always denotes the end of the **latest** period in the `subscription_periods` ledger (used for state). The plan limits in force come from the ledger period that covers `now` (BR-PLN-06).
8. Because the end day is recomputed from each period's start, a clamped month (e.g. 31st → 28th) **drifts** the anchor day on later renewals. This is accepted in v1 (no stored anchor day).

**Test vectors** (times in PKT; durations only, not prices)

| # | Case | Start | Computed end | Grace end (3 days) |
|---|---|---|---|---|
| V1 | Monthly | 2026-01-15 10:00 | 2026-02-15 10:00 | 2026-02-18 10:00 |
| V2 | Monthly, clamped | 2026-01-31 10:00 | 2026-02-28 10:00 | 2026-03-03 10:00 |
| V3 | Monthly renewal after V2 (stacks) | 2026-02-28 10:00 | 2026-03-28 10:00 | 2026-03-31 10:00 |
| V4 | Yearly, leap day | 2028-02-29 10:00 | 2029-02-28 10:00 | 2029-03-03 10:00 |
| V5 | Early renewal: active period ends 2026-03-10 10:00, approved 2026-03-01 | 2026-03-10 10:00 | 2026-04-10 10:00 | 2026-04-13 10:00 |
| V6 | Grace renewal: period ended 2026-02-15 10:00, approved 2026-02-17 | 2026-02-15 10:00 | 2026-03-15 10:00 | 2026-03-18 10:00 |
| V7 | Expired renewal: approved 2026-03-01 14:00 | 2026-03-01 14:00 | 2026-04-01 14:00 | 2026-04-04 14:00 |
| V8 | Trial: starts 2026-01-01 09:00 | — | `trialEndsAt` 2026-01-15 09:00 (state `expired` at exactly that instant) | n/a |

## 6. Manual EasyPaisa payment workflow (SaaS subscription)

### 6.1 Rules
- **BR-PAY-01 [STATED]** Initial verification is manual via EasyPaisa. No fake automated verification may exist.
- **BR-PAY-02 [STATED]** A pending payment never grants paid access.
- **BR-PAY-03 [STATED]** Owner submits: transaction reference, payment time, optional proof (file). Server adds: tenant, plan snapshot, expected amount, submitter, submission time.
- **BR-PAY-04 [STATED]** Only an authorized Super Admin may approve or reject. Decision records: reviewer, review timestamp, **verified amount**, reference, and **decision reason** (mandatory on rejection; **[PROPOSED]** also recorded on approval, can be a short note).
- **BR-PAY-05 [STATED]** Never collect EasyPaisa PIN, account password, or OTP. The submission form states this; input is validated to reject obvious secret-looking submissions in free text fields (best-effort warning) **[PROPOSED]**; server never logs payment form bodies verbatim.
- **BR-PAY-06 [STATED]** Duplicate transaction approval is impossible: a payment can transition out of `pending` exactly once (atomic conditional update).
- **BR-PAY-07 [STATED]** Duplicate extension is impossible: each subscription period record references its source payment with a **unique index**; approval and period creation happen in one database transaction.
- **BR-PAY-08 [PROPOSED, A-18, Q-26]** Normalized reference is unique among `pending` and `approved` payments platform-wide (database constraint). A **rejected** reference may be resubmitted **only by the same tenant** (service check); a different tenant submitting a previously rejected reference is refused with `DUPLICATE_REFERENCE` and flagged in the audit log for Super Admin review.
- **BR-PAY-09 [PROPOSED, A-24]** At most one `pending` payment per tenant.
- **BR-PAY-10 [PROPOSED default, Q-25b]** Amount handling: the reviewer sees `expectedAmountPaisa` vs. `claimedAmountPaisa` and **must enter `verifiedAmountPaisa`** (> 0); the system never auto-approves. `verified < expected` → approval is **blocked**; the reviewer rejects with a reason (no partial credit; the owner submits a new payment). `verified = expected` → approve. `verified > expected` → approval is allowed; the difference is stored as `excessPaisa`, **no credit is applied** and no refund workflow exists in v1 (Q-06).
- **BR-PAY-13 [PROPOSED, A-28]** While `suspended`, new payment submission is refused with `SUBSCRIPTION_RESTRICTED`; owners use the support path (Q-32).
- **BR-PAY-14 [PROPOSED, A-36, Q-25b]** `paidAt` must not be in the future (small configurable clock-skew tolerance) and not older than `payment.maxPaymentAgeDays` (config, default 30). The reference format is validated only for length and a restricted character set; **no EasyPaisa-specific format is assumed** until you provide a real sample (Q-25, LG-04).
- **BR-PAY-15 [DECIDED, Q-25; calendar A-38]** A **review target of 1–2 business days** is shown to owners. It is configurable (`payment.reviewTarget`), displayed as "typically reviewed within 1–2 business days — not a guarantee", and is **never represented as a guaranteed service level**. It is display-only plus an internal "overdue for review" flag in the Super Admin queue; **nothing is auto-approved or auto-rejected** when it passes.
- **BR-PAY-16 [DECIDED, Q-25]** Authorized manual review only, with amount and reference checks (BR-PAY-08/10/14), duplicate-payment safeguards (BR-PAY-06/07/08), a reviewer audit entry, and a **mandatory rejection reason**. The system never collects EasyPaisa PINs, passwords, or OTPs (BR-PAY-05).
- **BR-PAY-17 [PROPOSED, Q-40]** After approval the owner can view a **subscription payment receipt** (payment confirmation: reference, plan, period, verified amount in PKR, receipt number). Template configurable; not a tax invoice until LG-02 is cleared.
- **BR-PAY-11 [PROPOSED]** The owner **cannot edit** a submitted payment; they may withdraw and resubmit.
- **BR-PAY-12 [PROPOSED]** The reviewer cannot be the same user as the submitter (only relevant if Super Admin also owns a tenant).

### 6.2 Flow
1. Owner opens Billing → sees plan, expected amount, and Super-Admin-configured payment instructions (**recipient name and number are configurable** **[DECIDED, Q-25]**, plus how to pay) and the configurable review-time target (BR-PAY-15).
2. Owner pays **outside the system** in EasyPaisa. Nothing is entered into HostelHub that could move money.
3. Server checks: email verified, phone verified, tenant not `suspended` (A-28), no other pending payment (A-24), `paidAt` valid (BR-PAY-14), reference format valid and not duplicate (BR-PAY-08).
4. Payment created as `pending`; owner sees "Awaiting review"; **access is unchanged**.
5. Super Admin reviews queue, opens proof via an authorized endpoint, enters verified amount, then approves/rejects with reason.
6. On approve (single DB transaction): payment `pending → approved` (conditional update), `subscription_periods` row inserted (unique `sourcePaymentId`), subscription dates updated, audit log written. If any step fails, nothing is applied.
7. Owner and tenant are notified (channel per Q-20). On reject: owner sees the reason and may resubmit.

## 7. Grace, expiry, and data access after expiry

- **BR-EXP-01 [STATED]** Expiry never deletes data. No scheduled job, state change, or UI action removes tenant data because of subscription status.
- **BR-EXP-02 [STATED]** Safe billing/support and authorized data-access paths remain available after expiry.
- **BR-EXP-03 [STATED, default]** Grace default = 3 days; configurable (`platform_config.grace.days`). Zero is allowed (disables grace) **[PROPOSED]**.
- **BR-EXP-04 [PROPOSED]** A single server-side **subscription gate** classifies every route as `public`, `billing`, `billing_write`, `read`, `write`, `collect`, or `export`, and checks it against the effective state. No ad-hoc checks inside handlers. `collect` is the narrow class for recording resident fee payments (BR-EXP-05).
- **BR-EXP-05 [DECIDED, Q-09b; details Q-38]** While `expired`, **authorized owners and accountants** — the Owner and staff holding `fees.collect` — may record **legitimate payments against existing resident dues**, subject to policy and audit logging: (a) only against a voucher already `issued` or `partially_paid`; (b) amount ≤ outstanding balance (BR-FEE-03); (c) the receipt is generated normally; (d) an audit entry `fee.payment.record` stores the effective subscription state; (e) nothing else becomes writable — **new bookings, check-in, voucher issuance, adjustments, voids, and other ordinary operations stay blocked**. Reversals while expired are limited per the Q-38 default.
- **BR-EXP-06 [DECIDED, Q-09b]** A **security suspension may impose stricter limits** than expiry: while `suspended`, the `collect` class is blocked and operational data is not accessible; billing view and support stay available to the Owner.

### Access matrix **[Q-09, Q-10, A-09, A-10 proposed; Q-09b DECIDED; `trial_pending` per Q-36 default]**

✅ allowed · 👁 read-only · ⛔ blocked

| Capability | `trial_pending` | `trialing` / `active` | `grace` | `expired` | `suspended` |
|---|---|---|---|---|---|
| Login (all tenant roles) | Owner only | ✅ | ✅ | ✅ | Owner only |
| Owner: verify email/phone, edit own profile | ✅ | ✅ | ✅ | ✅ | ✅ |
| Owner: onboarding — tenant profile and first branch (within trial branch limit) | ✅ **[Q-36]** | ✅ (within plan limits) | ✅ | 👁 | ⛔ |
| Owner: billing page, view payment history, withdraw own pending payment | ✅ | ✅ | ✅ | ✅ | ✅ |
| Owner: submit a **new** subscription payment (needs verified email + phone) | ✅ (path to `active`) | ✅ | ✅ | ✅ | ⛔ (A-28; use support) |
| Owner: contact support / billing help | ✅ | ✅ | ✅ | ✅ | ✅ |
| Owner: operational data (rooms, residents, vouchers, reports) | ⛔ (none yet) | ✅ | ✅ (banner) | 👁 | ⛔ |
| Owner: **export own tenant data** (authorized, audited) — *delivered in Phase 9; `501 NOT_IMPLEMENTED` before* | ⛔ (nothing to export) | ✅ | ✅ | ✅ | ✅ **[Q-11]** |
| Owner/Staff: create/modify operational data (bookings, check-in/out, vouchers, adjustments, voids, other writes) | ⛔ | ✅ | ✅ | ⛔ | ⛔ |
| **Owner / staff with `fees.collect`: record a payment against an existing issued resident due** (gate `collect`, audited) | ⛔ | ✅ | ✅ | ✅ **[DECIDED Q-09b]** | ⛔ (stricter) |
| Owner: reverse a payment recorded during expiry (gate `collect`, reason required) | ⛔ | ✅ (ordinary reversal) | ✅ | ✅ Owner only **[Q-38 default]** | ⛔ |
| Staff: portal access | ⛔ (no staff yet) | ✅ | ✅ | 👁 (assigned scope; plus `collect` if permitted) | ⛔ |
| Student: own vouchers/receipts/balance/profile | ⛔ (no students yet) | ✅ | ✅ | 👁 | ⛔ **[Q-09]** |
| Student: new complaints/leave, notices | ⛔ | ✅ | ✅ | ⛔ | ⛔ |
| Super Admin: tenant metadata, subscription, payments | ✅ | ✅ | ✅ | ✅ | ✅ |
| Super Admin: tenant operational data | ⛔ routine; support grant only (A-10) | same | same | same | same |
| Any data deletion because of expiry (including trial expiry) | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |

Notes: expired tenants keep billing, support, and authorized historical (read-only) access, and may keep recording legitimate payments against existing dues; everything else operational is blocked, including new bookings. Students can still see what they owe. During Phase 4, read-only access plus the billing/support path is the authorized data-access path; the full export arrives in Phase 9. Whether the Q-38 reversal limits are right is still awaiting your approval.

## 8. Tenant isolation rules

- **BR-TEN-01 [STATED]** Every tenant-owned document carries `tenantId` (and `branchId` where it belongs to a branch). Both are set by the server from the authenticated principal or the already-authorized parent record — never from the request body.
- **BR-TEN-02** Every repository query for tenant-owned data **requires** a tenant context; a query without it throws (fails closed).
- **BR-TEN-03** Lookups by id are always `{ _id, tenantId }`. A record that exists in another tenant returns **404**, not 403 (no existence leak).
- **BR-TEN-04** Branch-scoped roles (staff, student) additionally filter by allowed `branchId`s derived server-side.
- **BR-TEN-05** Files/PDFs are stored under tenant-prefixed keys; downloads re-check tenant, role, and resource ownership on every request. No public file URLs.
- **BR-TEN-06** Aggregations/reports must start with a `$match` on `tenantId`; reviewed in code review and covered by isolation tests.
- **BR-TEN-07** Super Admin cross-tenant endpoints exist only under `/api/v1/admin/*`, are limited to platform metadata, and are never reused by tenant roles.
- **BR-TEN-08** An automated **isolation suite** calls every tenant-scoped endpoint with a token from tenant B against tenant A's ids and must receive 404/403 with no data.

## 9. Permissions

### 9.1 Role capabilities (summary)

| Domain | Super Admin | Owner | Staff (permission-gated) | Student |
|---|---|---|---|---|
| Platform config, plans | ✅ (authorized level) | ⛔ | ⛔ | ⛔ |
| Tenants, subscriptions, payment review | ✅ (authorized level) | own subscription only | ⛔ | ⛔ |
| Audit logs | ✅ platform (`audit.read`) | ⛔ in v1 (deferred, A-31) | ⛔ | ⛔ |
| Branches | metadata only | ✅ | read assigned | ⛔ |
| Staff mgmt | ⛔ | ✅ | ⛔ | ⛔ |
| Rooms/beds/residents/bookings | ⛔ | ✅ | by permission | own profile |
| Fee structures / vouchers / payments / expenses | ⛔ | ✅ | by permission | own vouchers, receipts, balance |
| Complaints | ⛔ | ✅ | by permission | own |
| Leave / visitors / notices | ⛔ | ✅ | by permission | own leave, notices read |
| Reports | platform | ✅ | by permission | ⛔ |

### 9.2 Staff permission keys **[PROPOSED — Q-13]**
`residents.read`, `residents.write`, `rooms.read`, `rooms.write`, `bookings.write`, `fees.read`, `fees.collect`, `fees.manage`, `expenses.write`, `complaints.read`, `complaints.manage`, `leave.review`, `visitors.manage`, `notices.publish`, `reports.read`.
Presets (e.g., "Warden") are convenience bundles stored as plain permission sets; the backend checks permission keys, never role names. Preset **contents** are not final until Q-13 is approved (an illustrative Warden bundle: `residents.read`, `rooms.read`, `bookings.write`, `complaints.read`, `complaints.manage`, `leave.review`, `visitors.manage`, `notices.publish`).

### 9.3 Staff and branch rules **[PROPOSED — Q-13]**
- **BR-PRM-01** The Owner implicitly holds every tenant permission on **all** branches of the tenant.
- **BR-PRM-02** A staff member is assigned to **at least one** branch. Their permission set applies **uniformly** to all assigned branches (no per-branch permission differences in v1).
- **BR-PRM-03** All staff list/read/write queries are filtered server-side by the assigned branch ids; ids from other branches return 404.
- **BR-PRM-04** Only the Owner changes staff permissions or branch assignments; each change is audited, and the staff member's sessions are re-evaluated immediately.
- **BR-PRM-05** No one can grant a permission they do not hold; staff can never edit their own permissions or role.

### 9.4 Authorization order on every request
1. Authenticate → 2. Resolve tenant/branch context from principal → 3. Subscription gate (§7) → 4. Role/permission check → 5. Resource-level ownership check (student → own resident record; staff → assigned branch) → 6. Execute → 7. Audit if sensitive.

### 9.5 Super Admin permissions and audit **[PROPOSED — Q-10, A-10, A-29, A-31]**
- **BR-SAD-01** Platform permission keys: `payments.review`, `config.write`, `tenants.suspend`, `hostel.verify`, `audit.read`, `support.access`. An "authorized Super Admin" for a given action is one holding the matching key; keys are granted out-of-band (A-29), never through tenant-facing APIs.
- **BR-SAD-02** Super Admin accounts are created only by a bootstrap script using environment-supplied secrets: **no default credentials, no public registration**.
- **BR-SAD-03** Super Admin has **no routine access** to tenant operational data. Support access requires an owner-granted, **read-only, time-boxed** `support_access_grant`; every read under a grant is audited. Payment proofs are viewable only with `payments.review`.
- **BR-SAD-04** A reviewer can never review a payment submitted by their own user id.
- **BR-SAD-05** `config.write` and `payments.review` are separate keys so a config editor cannot also approve payments unless explicitly granted both. Changes to payment instructions are audited with before/after values.
- **BR-SAD-06** Two-person approval is **off** in v1 (design hook only; Q-10).
- **BR-SAD-07** Reading the audit log is itself recorded (actor, filter, time) so reviewers of the audit are accountable.

## 10. Fee-voucher lifecycle (resident fees)

### 10.1 States **[PROPOSED]**
`draft → issued → partially_paid → paid`, plus `void`. **Overdue** is a derived flag (`dueDate < today AND balance > 0`), not a state.

| From | To | Trigger | Actor | Rule |
|---|---|---|---|---|
| — | `draft` | Create / generate | Owner / staff with `fees.manage` | Editable |
| `draft` | `issued` | Issue | same | Assigns voucher number; **lines become immutable**; visible to student |
| `issued` | `partially_paid` | Payment `0 < paid < total` | Staff with `fees.collect` / Owner | |
| `issued`/`partially_paid` | `paid` | `balance = 0` | System | |
| `issued`/`partially_paid` | `void` | Void with reason | Owner / `fees.manage` | Allowed only when **net payments = 0** (reverse any payments first); reason required (A-32) **[PROPOSED]** |
| `draft` | *(discarded)* | Discard | creator | **Soft delete** (`deletedAt`); draft only; never issued data (A-32) |
| `paid` | — | Terminal | | Corrections via reversal entries |

### 10.2 Rules
- **BR-FEE-01** Issued voucher lines are immutable; corrections use adjustment lines (discount/waiver/penalty) with reason and audit, or void-and-reissue.
- **BR-FEE-02** Payments are **append-only**. A correction is a reversal entry with reason; payments are never edited or deleted.
- **BR-FEE-03** A payment amount is positive, in paisa, and may not exceed the outstanding balance unless advance credit is allowed (Q-17; default: blocked).
- **BR-FEE-04** Applying a payment and updating voucher `paidAmount/balanceAmount/status` occur in a single DB transaction. A client-supplied `Idempotency-Key` makes retries safe.
- **BR-FEE-05** Each payment gets exactly one receipt with a sequential per-branch number (A-17). Receipts are immutable; a reversal produces a linked reversal receipt/credit note (`kind = reversal`, A-33) **[PROPOSED]**.
- **BR-FEE-06** Student sees only their own `issued`+ vouchers. Drafts are never visible.
- **BR-FEE-07** Voucher PDFs render from the stored issued snapshot (not from live fee structure), after an authorization check.
- **BR-FEE-08 [OPEN, Q-14]** Who may record payments and whether students can submit proof/pay online.
- **BR-FEE-09** Resident fee payments never touch subscription tables or reports (BR-GEN-03).
- **BR-FEE-10 [PROPOSED defaults, Q-15/16/17]** v1 has **no automatic late fees**; discounts/penalties are manual adjustment lines; a security deposit is an ordinary voucher component with no automated refund workflow (Q-16 deferred); overpayment/advance credit is **blocked**.
- **BR-FEE-11** Resident-fee `method` is a configurable **label** (e.g., cash, bank transfer) that records how the hostel received money **outside** HostelHub. No payment is processed or verified by the system, and no EasyPaisa/gateway integration exists for resident fees (Q-14).
- **BR-FEE-12** Only Owner and staff holding `fees.collect` record fee payments; students cannot record or submit payments or proofs in v1 (Q-14 default). Recording remains allowed while `expired` under BR-EXP-05.

## 11. Complaint lifecycle

### 11.1 States **[PROPOSED — Q-18]**
`submitted → acknowledged → assigned → in_progress → resolved → closed`, plus `rejected`, `withdrawn`, and `reopened`.

| From | To | Actor | Rule |
|---|---|---|---|
| — | `submitted` | Student | Tenant/branch/resident set server-side |
| `submitted` | `acknowledged` | Staff `complaints.manage` / Owner | optional step |
| `submitted`/`acknowledged` | `assigned` | Staff/Owner | assignee must be staff with access to that branch |
| `assigned` | `in_progress` | Assignee/Owner | |
| `in_progress` | `resolved` | Assignee/Owner | resolution note required |
| `resolved` | `closed` | Student confirms, or auto-close after N days (config) | |
| `resolved` | `reopened` | Student within reopen window (config) | returns to `assigned`; counted |
| `submitted`/`acknowledged` | `rejected` | Staff/Owner | reason required, visible to student |
| `submitted`/`acknowledged`/`assigned` | `withdrawn` | Student | |

- **BR-CMP-01** Status history is append-only: `{from, to, actor, at, note}`.
- **BR-CMP-02** Comments are either `public` (student-visible) or `internal` (staff-only). The student API never returns internal notes.
- **BR-CMP-03** Students can only see and act on their own complaints.
- **BR-CMP-04** Complaint text is untrusted input: sanitized/escaped on output (stored-XSS defense).
- **BR-CMP-05 [PROPOSED defaults, Q-18, A-35]** v1: category chosen from a tenant-configurable list (default `General`); **no priority, SLA timers, escalation, or attachments**; reopen window 7 days and auto-close 7 days after `resolved` without student response (both configurable, awaiting approval).

## 12. Leave, visitors, notices **[PROPOSED — Q-19]**
- **Leave:** `pending → approved | rejected | cancelled` (student may cancel while pending or before start). Reviewed by staff with `leave.review` or Owner; decision reason stored. Effect on fees is undefined (Q-19).
- **Visitors:** log entry created by staff: `checked_in → checked_out`. Student pre-registration is undefined (Q-19).
- **Notices:** `draft → published → archived`; audience = tenant, branch, or specific residents; students see only notices that target them.

## 13. Student portal rules
- **BR-STU-01** Student identity maps to exactly one resident record (A-15); all queries are filtered by that resident id server-side.
- **BR-STU-02** Allowed: own vouchers (`issued`+), own balance, own receipts, own complaints and status (public comments only), notices addressed to them, own leave requests, own profile.
- **BR-STU-03** Profile editing is limited to a whitelisted set of fields (e.g., contact details, photo). Fields like name on record, CNIC, room, fees, status are staff-managed **[PROPOSED]**.
- **BR-STU-04** Voucher PDF download re-checks ownership on every request.
- **BR-STU-05** Students never see other residents, staff internals, or tenant financial totals.
- **BR-STU-06** Access after expiry per §7 matrix.

### 13.1 Student identity and account activation **[PROPOSED — Q-12, A-30, A-37]**
- **BR-STU-07** A student account can exist only through an **invitation** created by the Owner or by staff holding `residents.write`, for an **existing resident record in the same tenant**. The invitation is bound to that resident id **server-side**; the accept request cannot choose a resident.
- **BR-STU-08** Accepting an invitation: single-use, hashed, expiring token; the invited email is the account email (control proven by receiving the token); the user chooses a password; the new user gets `role = student`, `tenantId` from the invitation, and `residents.userId` is set **atomically**. If the resident is already linked, the invitation is refused.
- **BR-STU-09** The student login identifier is **email**. Students are **not** required to verify a phone number (that rule applies to owners before paying).
- **BR-STU-10** One account ↔ one resident, and one resident ↔ at most one account (unique constraint). A student belongs to one tenant and one branch at a time (A-15).
- **BR-STU-11** Lifecycle: after check-out the student keeps **read-only** access to own vouchers, receipts, and balance until the Owner archives the resident; archiving disables login and revokes sessions (A-37).
- **BR-STU-12** The Owner or staff with `residents.write` can disable a student's login at any time; sessions are revoked.

### 13.2 Student access verification matrix
The principal for a student carries `residentId`, **resolved server-side** from `residents.userId` (never from the request).

| Resource | Student may | Server-side enforcement | Student may **not** |
|---|---|---|---|
| Own resident record | Read; edit whitelisted profile fields | `GET/PATCH /student/me` takes no id; filter `{tenantId, _id: principal.residentId}` | Read/edit any other resident; use `/residents/*` (403 by role) |
| Vouchers | List/read/download own `issued`+ vouchers | filter `{tenantId, residentId}` and `status ≠ draft/void-hidden` | Drafts; other residents' vouchers; staff voucher routes (403) |
| Receipts | List/read/download own | filter `{tenantId, residentId}` | Other residents' receipts; staff receipt routes (403) |
| Balance | Own total | computed from own vouchers only | Any tenant-wide totals |
| Complaints | Create; read own; public comments; withdraw/reopen/confirm own | filter `{tenantId, residentId}`; internal comments stripped | Other complaints; staff transition/assign routes (403); internal notes |
| Leave requests | Create; read own; cancel own while allowed | filter `{tenantId, residentId}` | Other residents' requests; staff decision route (403) |
| Notices | Read notices whose audience includes the student | audience filter | Drafts/archived; notices for other audiences |
| Files (e.g., own photo) | Own only | ownership check | Anyone else's files; payment proofs |
| Other residents, staff, tenant finances | — | not exposed | Everything |

Cross-tenant: a student token from tenant A against tenant B ids returns 404 (BR-TEN-03).

## 14. Configuration-driven items **[STATED + PROPOSED structure]**

| Config | Key (proposed) | Default |
|---|---|---|
| Trial duration | `trial.durationDays` | 14 |
| Trial resident limit | `trial.maxActiveResidents` | 20 |
| Trial branch limit | `trial.maxBranches` | 1 |
| Grace period | `grace.days` | 3 |
| Plans | `plans[]` | **No prices invented here** — Super Admin defines |
| Payment instructions | `payment.instructions` | Set by Super Admin (Q-25) |
| EasyPaisa recipient name/number | `payment.recipient.name/number` | Configurable, **[DECIDED]**; real values supplied by you (LG-04) |
| Review target | `payment.reviewTarget` (1–2 business days, display text) | **[DECIDED]** configurable; not a guarantee |
| Invoice/receipt templates | `templates.*` | Scope per Q-40 (awaiting approval); PKR only; no tax fields until LG-02 |
| Proof limits | `payment.proof.maxBytes/types` | 5 MB, JPG/PNG/PDF (A-16) |
| OTP policy | `otp.*` | A-23 |
| Payment age limit | `payment.maxPaymentAgeDays` | 30 (A-36, **awaiting approval**) |
| Auth lockout | `auth.lockout.*` | 5 failures / 15 min (A-34, **awaiting approval**) |
| Complaint reopen window | `complaints.reopenWindowDays` | 7 (A-35, **awaiting approval**) |
| Complaint auto-close | `complaints.autoCloseDays` | 7 after `resolved` (A-35, **awaiting approval**) |

- **BR-CFG-01** Config changes are audited with before/after values and actor.
- **BR-CFG-02** Config is validated (min/max) on write; invalid config is rejected.
- **BR-CFG-03** No real prices, account numbers, or phone numbers are committed to the repository; seed data uses clearly fake placeholders.
- **BR-CFG-04 [DECIDED, Q-04b]** No price is hard-coded anywhere in source; trial limits (default 14 days / 20 active residents / 1 branch) and grace days are configuration.

## 15. Audit log rules
- **BR-AUD-01 [STATED]** Audited events include: login security events, verification changes, payment submit/withdraw/approve/reject, subscription changes, suspension, plan/config changes, staff permission changes, voucher void/adjustment, payment reversal, data export, support-access grants, document access of payment proofs, trial eligibility outcomes (`trial.started`, `trial.denied`), fee payments recorded while `expired`.
- **BR-AUD-02** Entries are append-only: `{at, actorId, actorRole, tenantId?, action, entityType, entityId, before?, after?, reason?, ip, requestId}`. Passwords, OTPs, tokens, and full payment-proof contents are never stored.
- **BR-AUD-03** The application database user has no update/delete rights on `audit_logs` where the platform allows it **[PROPOSED]**.

## 16. Files, privacy, backups, and deployment rules **[DECIDED principles — Q-21, Q-22, Q-24, Q-28; details proposed]**
- **BR-FIL-01 [DECIDED, Q-22]** There is **no public access** to student documents, payment proofs, vouchers, or receipts without authorization, and no public file URLs. Files live behind a **private file-storage abstraction**, in private storage under tenant-prefixed keys and are streamed through an authorized endpoint that re-checks tenant, role, permission, and resource ownership every time.
- **BR-FIL-02** Payment proofs: JPG/PNG/PDF, max 5 MB (A-16); viewable only by the owning tenant's Owner and by a Super Admin holding `payments.review`; every access is audited. File contents are never logged.
- **BR-FIL-03** Files are never deleted because of subscription expiry (BR-EXP-01). Any future deletion/retention process requires your approval (Q-11).
- **BR-FIL-04** The storage provider, database region/tier, and any email/SMS provider are **not chosen**; selection is deferred to deployment planning and recorded as launch gates (LG-05, LG-06, LG-08). Development uses a local-disk adapter that is **hard-disabled in production** (A-13).
- **BR-FIL-05 [DECIDED, Q-21]** Production requires **automated backups appropriate to the selected hosting and database services**, a **documented retention policy**, **restricted backup access**, and **periodic restore tests**. Provider capabilities are verified before the production service is chosen. Concrete retention period, RPO and RTO values are not yet set (LG-07).
- **BR-FIL-06 [DECIDED, Q-28]** Work proceeds on **local development first, then staging with automated checks**. I recommend hosting and CI options, but **nothing is deployed, provisioned, or purchased** without your explicit approval, and the production provider is decided before launch (LG-08). CI configuration may be authored but not enabled.
- **BR-FIL-07 [DECIDED, Q-24]** PII is minimized: collect only fields a feature needs. **CNIC collection is not mandatory by default.** Whether CNIC may be optional or requirable, and whether CNIC images or other resident documents can be uploaded in v1, is Q-39 (default: optional number only, never required, no document upload in v1).
- **BR-FIL-08 [DECIDED, Q-24]** Privacy, retention, consent, and legal questions are documented for **qualified local review before launch** (decision-register §10, LG-03). **No legal compliance is claimed** without that verification; these rules are technical controls only.
