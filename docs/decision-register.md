# HostelHub — Decision Register (Phase 0, v3)

| Field | Value |
|---|---|
| Status | **Your 2026-10-17 decisions are recorded as resolved. Everything else is still PROPOSED — nothing is approved unless this register says "Resolved".** |
| Purpose | One place that classifies every open question (`Q-*`) and assumption (`A-*`), shows what blocks each phase, and lists launch gates that are deliberately **not** decided yet. |
| Source of truth | This file decides the *status* of an item; [requirements.md](requirements.md) §6–7 keeps the original wording. |
| Not claimed | No legal/compliance guarantee, no EasyPaisa integration, no payment or provider credentials, and no subscription prices appear anywhere in the Phase 0 documents. |

## 1. How to read this

| Class | Meaning |
|---|---|
| **R — Resolved** | You made an explicit project decision (2026-10-17). |
| **D — Recommended default awaiting approval** | I propose a default; it is *not* policy until you approve or change it. |
| **N — Requires my decision** | No safe default exists. **None remain** after your decisions; the residual choices they left open are tracked as launch gates in §5. |
| **L — Deferred** | Can wait for a later phase; a default is noted for planning. |

"Blocks that phase?" means: *that phase should not start until the item is approved.* "No" means development can proceed using the recommended default or because the item only matters at launch.

Where your decision approved a principle but not every specific I had bundled with it, I **split** the item (for example `A-12` approved, `A-12b` still proposed) so nothing is approved silently.

## 2. Summary

| Group | Entries | Resolved (R) | Recommended default (D) | Requires my decision (N) | Deferred (L) |
|---|---|---|---|---|---|
| Questions (`Q-01…Q-40` incl. `Q-04b`, `Q-09b`, `Q-25b`) | 43 | 11 | 25 | 0 | 7 |
| Assumptions (`A-01…A-38` incl. `A-12b`, `A-20b`, `A-21b`) | 41 | 4 | 35 | 0 | 2 |
| Extra decisions (`E-*`) | 1 | 1 | 0 | 0 | 0 |
| **Total** | **85** | **16** | **60** | **0** | **9** |

Launch gates (not decided, not approved): **8** — see §5. Five new questions (Q-36…Q-40) and four assumption remainders (A-12b, A-20b, A-21b, A-38) were raised by your decisions.

## 3. Approved decisions log (2026-10-17)

| # | Your decision | Recorded as | Applied in | **Not** approved (remainder) |
|---|---|---|---|---|
| 1 | Tenant → Branch; tenant = one hostel-owning organization with multiple branches; branch data tenant-scoped | Q-01, A-01 resolved | business-rules §8, data-model, architecture §6 | Q-02 (what tenant verification involves) |
| 2 | TypeScript for frontend and backend | E-01 resolved | architecture §2 | — |
| 3 | Consistent JSON format, centralized errors, validation, consistent pagination | A-12 resolved | api-contracts §1 | A-12b (page size 20/max 100, Idempotency-Key) |
| 4 | Monorepo, separate frontend/backend apps, shared types/contracts | A-20 resolved | architecture §3 | A-20b (npm workspaces, folder names) |
| 5 | Vitest, Supertest, Playwright; verify version compatibility before implementation | A-21 resolved; Phase 1 precondition (§6) | architecture §17, roadmap | A-21b (mongodb-memory-server replica set) |
| 6 | Prices configurable by Super Admin, never hard-coded; final pricing approved before launch; trial limits configurable (14 / 20 / 1) | Q-04b resolved; LG-01 | business-rules BR-PLN-08, BR-CFG-04 | Actual price values (launch gate) |
| 7 | Provider-independent email/SMS interfaces; no invented credentials; no delivery claims without a provider | Q-07 resolved; LG-05 | business-rules BR-VER-05/07, architecture §12 | Provider choice (launch gate); A-13 details |
| 8 | After expiry, owners/accountants may record legitimate payments against existing dues (audited); new bookings blocked; billing, support, historical access stay; suspension may be stricter | Q-09b resolved | business-rules BR-EXP-05/06 and §7 | Q-38 (reversals, check-out); staff/student rows of Q-09 |
| 9 | Automated backups, retention policy, restricted access, periodic restore tests; verify provider capabilities | Q-21 resolved; LG-07 | business-rules BR-FIL-05 | Retention/RPO/RTO values |
| 10 | Private file-storage abstraction; no public access to student documents, proofs, vouchers, receipts | Q-22 resolved; LG-06 | business-rules BR-FIL-01 | Provider; A-16 limits; Q-39 documents |
| 11 | CNIC not mandatory by default; minimize data; legal questions to qualified local review; no compliance claims | Q-24 resolved; LG-03 | business-rules BR-FIL-07/08, §10 below | Q-39 (optional/required/images) |
| 12 | EasyPaisa recipient configurable; no PIN/password/OTP; manual review with checks, audit and rejection reason; 1–2 business-day configurable target, not a guarantee | Q-25 resolved; LG-04 | business-rules BR-PAY-15/16 | Real recipient details; reference-format sample; A-38 |
| 13 | Local first, then staging with automated checks; recommend options; no purchase/deploy without approval | Q-28 resolved; LG-08 | architecture §18/21 | Production provider and CI choice |
| 14 | PKR; configurable invoice/receipt templates; no invented tax; tax fields = launch decisions | Q-29 resolved; LG-02 | business-rules BR-PLN-07 | Q-40 (template scope); tax fields |
| R1 | Email and phone verification before the payment workflow | Already FR-AUTH-04 / BR-VER-02 | — | — |
| R2 | Trial starts after required verification and eligibility checks | Q-34 resolved | business-rules BR-TRL-03 | Q-36, Q-37 (details) |
| R3 | Trial expiry never deletes data | BR-TRL-09 / BR-EXP-01 | — | — |
| R4 | 3-day configurable grace for paid subscriptions | BR-EXP-03 (already stated) | — | Q-03 ("trial has no grace" wording) |
| R5 | Pending payment never grants access; approval/extension safe against duplicates | Already BR-PAY-02/06/07 | — | — |
| R6 | Tenant verification separate from account verification and subscription status | BR-VER-08 | — | — |
| R7 | Distinct student, staff, owner, Super Admin permissions | business-rules §9, §13.2 | — | Q-13 preset contents |

## 4. What blocks each phase

| Phase | Items to approve before it starts | Count |
|---|---|---|
| 1 Foundation | A-20b, A-21b | 2 |
| 2 Identity & verification | Q-30, A-04, A-05, A-13, A-23, A-29, A-34 | 7 |
| 3 Tenancy, onboarding, staff | Q-12, Q-13, A-15, A-30 | 4 |
| 4 Subscriptions & Super Admin | Q-03, Q-04, Q-05, Q-09, Q-10, Q-25b, Q-26, Q-32, Q-35, Q-36, Q-37, A-02, A-03, A-06, A-07, A-08, A-09, A-10, A-16, A-18, A-24, A-26, A-27, A-28, A-36, A-38 | 26 |
| 5 Hostel core | Q-08, Q-39, A-19, A-37 | 4 |
| 6 Resident fees | Q-14, Q-15, Q-17, Q-38, A-17, A-32, A-33 | 7 |
| 7 Student portal & services | Q-18, Q-19, A-35 | 3 |
| 8 Staff portal | — | 0 |
| 9 Reports, notifications, backups | — | 0 |
| 10 Hardening & release readiness | — | 0 |

**Phase 1 blockers:** only `A-20b` (npm workspaces and folder layout) and `A-21b` (mongodb-memory-server as a replica set) — both are tooling details I will confirm together with the version-compatibility memo (§6) before anything is installed — plus your final approval of the Phase 0 package. Your decisions already cleared `E-01`, `A-12`, `A-20` and `A-21`.

## 5. Launch gates — explicitly deferred, **not approved**

These were left for later by your decisions. None is assumed.

| ID | Gate (must be satisfied before public launch) | Linked | Who |
|---|---|---|---|
| LG-01 | Final commercial pricing (monthly and yearly prices, any yearly discount, per-plan limits) approved by you and entered through configuration. | Q-04b | You |
| LG-02 | Tax and legally required invoice/receipt fields verified by qualified local review; templates updated accordingly. Until then receipts are payment confirmations, not tax invoices. | Q-29 | You + qualified local adviser |
| LG-03 | Privacy, retention, consent and legal questions (register §10) reviewed by qualified local advisers; outcomes recorded. No compliance claim before this. | Q-24 | You + qualified local adviser |
| LG-04 | Real EasyPaisa recipient name/number entered through configuration, and a real transaction-reference sample supplied so reference validation can be confirmed. | Q-25 | You |
| LG-05 | Email and SMS provider(s) selected by you, credentials supplied through environment secrets, and delivery tested end to end. | Q-07 | You |
| LG-06 | File-storage provider selected and configured as private storage. | Q-22 | You |
| LG-07 | Backup retention period, RPO and RTO documented; backup access restricted; provider capabilities verified; a restore test passed. | Q-21, A-14 | You + me (procedure) |
| LG-08 | Production hosting/database provider, region and CI chosen by you after my verified options memo; staging with automated checks proven. | Q-28, A-14 | You |

## 6. Phase 1 preconditions (approved)

1. **Compatibility memo first.** Before any dependency is installed, I will deliver a short memo listing exact versions of Node, TypeScript, Vite, React, Vitest, Supertest, Playwright, the MongoDB driver/Mongoose and mongodb-memory-server, checked against official sources at that time, with any incompatibilities. The sandbox used for these documents has no outbound network access, so this check happens at the start of Phase 1 using live sources — it has **not** been done yet.
2. No hosting, CI runner or paid service is created in Phase 1; a CI workflow file may be written but stays disabled.
3. I recommend hosting and CI options only with verified, current provider information, and nothing is purchased or deployed without your explicit approval.

## 7. Questions — decision register

| ID | Topic | Class | Recommended default / decision | Reason | Affected documents | Phase | Blocks that phase? |
|---|---|---|---|---|---|---|---|
| Q-01 | Domain hierarchy and hostel-verification scope | R — Resolved by explicit project decision | **Approved:** Tenant → Branch. A tenant represents one hostel-owning organization and can contain multiple branches; all branch data stays tenant-scoped. Tenant (hostel) verification is stored at tenant level and stays separate from account verification and subscription status. | Your decision of 2026-10-17 (technical decision 1 and the subscription rules). | requirements, business-rules §2.2/§8, architecture §6, data-model §4, api-contracts §2.2, acceptance (AC-TEN-07/08) | 3 | No |
| Q-02 | What tenant (hostel) verification involves and gates | D — Recommended default awaiting approval | A status badge (unverified, pending_review, verified, rejected). Super Admin with `hostel.verify` reviews manually and records a reason. It gates **nothing** in v1. No KYC or legal claim. | The brief and your rules require the state to be separate but define no gate; gating anything would invent policy. | business-rules §2.2, data-model §4.1, api-contracts §2.5 | 3 (status), 4 (review) | No |
| Q-03 | Grace period for the trial | D — Recommended default awaiting approval | No grace for the trial. An unpaid trial becomes `expired` at `trialEndsAt`; the owner can pay at any time (expired → active). | Your rule applies the 3-day grace to **paid** subscriptions and says trial expiry deletes nothing; the explicit wording "the trial has no grace" was not stated, so it stays for approval. | business-rules §3/§5, data-model §4.3, acceptance (AC-TRL-06, AC-SUB-*) | 4 | **Yes — Phase 4**. Partly supported by your paid-subscription grace rule. |
| Q-04 | Meaning of monthly and yearly | D — Recommended default awaiting approval | Calendar month / calendar year in Asia/Karachi; if the day does not exist use the month's last day; period end is exclusive; anchor-day drift after a clamped month is accepted in v1. A yearly discount is just a different configured price. | Natural for monthly billing and fully testable with the published vectors V1–V8. | business-rules §5.5, data-model §4.3/4.5, acceptance (AC-SUB-10) | 4 | **Yes — Phase 4** |
| Q-04b | Subscription prices, discount and per-plan limits | R — Resolved by explicit project decision | **Approved:** prices are configurable by Super Admin and never hard-coded; final commercial pricing must be approved before public launch (LG-01). Trial limits stay configurable with the proposed default of 14 days, 20 active residents and 1 branch. | Your decision of 2026-10-17 (business decision 6). | business-rules BR-PLN-08/BR-CFG-04, data-model §3.4, acceptance (AC-SAD-10) | 4 (config), launch gate | No. Actual price values remain a launch gate. |
| Q-05 | Renewal and grace-period calculations | D — Recommended default awaiting approval | New period starts at approval time from `trial_pending`, `trialing` or `expired`; at the previous period end from `active` or `grace` (early renewals stack, no cap in v1). Grace days are snapshotted into each period (A-27). | Owners who pay on time lose no paid days; deterministic and testable (V5–V7). | business-rules §5.5, data-model §4.3/4.5, acceptance (AC-SUB-04/05/11/12/13/14) | 4 | **Yes — Phase 4** |
| Q-06 | Plan changes, proration, refunds | L — Deferred to a later phase | v1 has no mid-term plan change, proration or refunds. The plan is chosen on each payment. If a lower plan leaves the tenant over its limits, data is kept and only new additions are blocked. | Not needed for the manual-payment launch; avoids inventing money rules. | business-rules BR-PLN-06 | 4 (v1 rule); later for more | No |
| Q-07 | Email and SMS providers | R — Resolved by explicit project decision | **Approved:** provider-independent email and SMS interfaces; no invented credentials; delivery is never claimed without a configured provider; provider selection is deferred to deployment planning (LG-05). | Your decision of 2026-10-17 (business decision 7). | business-rules BR-VER-05/07, architecture §12, api-contracts §2.1, acceptance (AC-AUTH-07/10/11) | 2 | No. Provider choice is a launch gate. |
| Q-08 | Definition and enforcement of "active resident" | D — Recommended default awaiting approval | Active = booking `checked_in`. The limit is enforced at check-in (409 `PLAN_LIMIT_REACHED`); reserved bookings do not count. | Matches the physical meaning of a resident living in the hostel; one clear enforcement point. | business-rules BR-TRL-06, data-model §6.5, acceptance (AC-TRL-04) | 5 | **Yes — Phase 5** |
| Q-09 | Access after expiry (staff, students, owner) | D — Recommended default awaiting approval | Matrix in business-rules §7: owner keeps billing, support and read-only historical data; staff read-only on assigned scope; students read-only on own vouchers, receipts, balance and profile; new operational writes blocked; recording payments against existing dues allowed (decided in Q-09b); nothing deleted. | Satisfies "no deletion" and "authorized data-access paths"; your Q-09b decision already confirms the owner-side parts (billing, support, historical access, new bookings blocked). | business-rules §7, architecture §7, acceptance (AC-EXP-*) | 4 | **Yes — Phase 4**. Staff and student rows still need your approval. |
| Q-09b | Recording resident fee payments while expired | R — Resolved by explicit project decision | **Approved:** after expiry, authorized owners and accountants (Owner and staff holding `fees.collect`) may record legitimate payments against existing resident dues, subject to policy and audit logging. New bookings and other ordinary operations stay blocked; billing, support and authorized historical data access remain available. A security suspension may impose stricter limits. | Your decision of 2026-10-17 (business decision 8). | business-rules BR-EXP-05/06 and §7, api-contracts (gate class `collect`), architecture §7, data-model §7.3, acceptance (AC-EXP-09/10/11) | 4/6 | No. Related limits (reversals, check-out) are Q-38. |
| Q-10 | Super Admin power, permission levels, approval controls | D — Recommended default awaiting approval | Six platform keys: `payments.review`, `config.write`, `tenants.suspend`, `hostel.verify`, `audit.read`, `support.access`. No routine access to tenant operational data; support access needs an owner-granted, read-only, time-boxed grant. Reviewer cannot review own submission. Two-person approval off in v1. Audit reads are audited. | Limits the blast radius of one admin account and keeps every sensitive action traceable. | business-rules §9.5, data-model §3.1/3.7, api-contracts §2.5, security T-15/T-16/T-61, acceptance (AC-SAD-*) | 4 | **Yes — Phase 4** |
| Q-11 | Export, retention and deletion | L — Deferred to a later phase | No deletion path in v1. Owner-triggered JSON/CSV export is built in Phase 9 (returns 501 until then). Phase 4's data-access path is read-only access plus support. | The brief only forbids deletion on expiry; export format needs real input later. | business-rules §7/§16, api-contracts §2.4, acceptance (AC-EXP-03) | 9 | No |
| Q-12 | Student identity and account activation | D — Recommended default awaiting approval | Students exist only through an invitation from Owner or staff with `residents.write`, bound server-side to an existing resident. Login is email. One account ↔ one resident. Phone verification not required for students. After check-out: read-only until the owner archives the resident. | Prevents self-signup into a tenant and keeps the student ↔ resident link unforgeable. | business-rules §13.1–13.2, data-model §3.1/5.1/6.3, api-contracts §2.1/2.8, acceptance (AC-STU-11…19) | 3 (schema), 5 (student invites) | **Yes — Phase 3** |
| Q-13 | Staff roles and branch-level permissions | D — Recommended default awaiting approval | Permission keys with optional presets; staff assigned to at least one branch; permissions apply uniformly to all assigned branches; Owner holds everything; only Owner edits permissions. Preset contents are illustrative until you approve. | Backend checks keys, not role names; avoids per-branch permission complexity in v1. | business-rules §9.2–9.3, data-model §5.2, acceptance (AC-PRM-*) | 3 | **Yes — Phase 3**. Your Q-09b text says "owners/accountants"; I map that to Owner plus staff holding `fees.collect`. An "accountant" preset is not defined until you approve this. |
| Q-14 | How resident fees are collected | D — Recommended default awaiting approval | Recorded manually by Owner or staff with `fees.collect`. Students cannot pay online or submit proofs in v1. No gateway or EasyPaisa integration for resident fees; `method` is just a label. | The brief lists vouchers, payments and receipts but no online resident payments; avoids inventing integrations. | business-rules BR-FEE-08/11/12, api-contracts §2.7, acceptance (AC-STU-18, AC-FEE-13) | 6 | **Yes — Phase 6** |
| Q-15 | Fee structure details | D — Recommended default awaiting approval | Fixed-amount components with labels; no automatic late fees; discounts and penalties as manual adjustment lines; voucher numbers sequential per branch. | Conservative minimum that supports vouchers, partial payments and receipts without inventing accounting policy. | business-rules §10, data-model §7, acceptance (AC-FEE-*) | 6 | **Yes — Phase 6** |
| Q-16 | Security deposits and refunds | L — Deferred to a later phase | A deposit is an ordinary voucher component; no automated refund workflow in v1. | Refund accounting is not in the brief. | business-rules BR-FEE-10 | 6 and later | No |
| Q-17 | Overpayment and advance credit | D — Recommended default awaiting approval | Blocked: a payment cannot exceed the voucher balance; no credit balances in v1. | Keeps the ledger simple and auditable. | business-rules BR-FEE-03, acceptance (AC-FEE-04) | 6 | **Yes — Phase 6** |
| Q-18 | Complaint categories, SLA, attachments, reopen and auto-close | D — Recommended default awaiting approval | Tenant-configurable category list (default General); no priority, SLA timers, escalation or attachments in v1; reopen window 7 days; auto-close 7 days after resolved without response (both configurable). | Delivers submit, track and resolve without extra upload surface or invented SLAs. | business-rules §11, data-model §8.1, acceptance (AC-CMP-*) | 7 | **Yes — Phase 7** |
| Q-19 | Leave approval, fee effect, visitor log scope | D — Recommended default awaiting approval | Owner or staff with `leave.review` approves; leave has no fee effect in v1; visitors are logged by staff only with no student pre-registration. | Minimal flows that match the brief's "leave" and "visitors" items. | business-rules §12, api-contracts §2.9 | 7/8 | **Yes — Phase 7** |
| Q-20 | Notification channels | L — Deferred to a later phase | In-app only in v1. Email/SMS only after provider approval. | Zero-cost default; owners already see billing status in-app. | architecture §12 | 9 | No |
| Q-21 | Backups: owner, RPO/RTO, retention, restore | R — Resolved by explicit project decision | **Approved:** automated backups appropriate to the selected hosting and database services, a documented retention policy, restricted backup access, and periodic restore tests; provider capabilities are verified before the production service is chosen. | Your decision of 2026-10-17 (business decision 9). | business-rules BR-FIL-05, architecture §21, requirements FR-BAK-01 | 9 | No. Concrete retention period, RPO and RTO values are launch gate LG-07. |
| Q-22 | File storage provider, limits, scanning | R — Resolved by explicit project decision | **Approved:** a private file-storage abstraction; no public access to student documents, payment proofs, vouchers or receipts without authorization; the actual provider is selected before deployment (LG-06). | Your decision of 2026-10-17 (business decision 10). | business-rules BR-FIL-01/04, architecture §11/21, data-model §8.6, acceptance (AC-FIL-*) | 4 | No. Provider choice is a launch gate; upload limits (A-16) still await approval. |
| Q-23 | Languages | D — Recommended default awaiting approval | English only in v1; strings externalized so Urdu/RTL can be added later. | Keeps v1 scope small without blocking later localization. | requirements NFR-I18N-01 | 1 | No |
| Q-24 | Data-protection obligations, CNIC, data residency | R — Resolved by explicit project decision | **Approved:** CNIC collection is not mandatory by default; personal data is minimized; privacy, retention, consent and legal questions are documented for qualified local review before launch (LG-03); no legal-compliance claim without verification. | Your decision of 2026-10-17 (business decision 11). | business-rules BR-FIL-07/08, data-model §6.3, security §4.6, decision-register §10 | 3/5 | No. Optional/required CNIC and documents: Q-39. Legal review is launch gate LG-03. |
| Q-25 | EasyPaisa instructions content, reference format, review SLA | R — Resolved by explicit project decision | **Approved:** EasyPaisa recipient name/number configurable; PINs, passwords and OTPs are never collected; authorized manual review with amount and reference checks, duplicate-payment safeguards, reviewer audit logs and a mandatory rejection reason; a 1–2 business-day review target that is configurable and never represented as a guaranteed service level. | Your decision of 2026-10-17 (business decision 12). | business-rules BR-PAY-15/16, data-model §3.5/4.4, api-contracts §2.4, acceptance (AC-PAY-24/26) | 4 | No. Real recipient details and a real reference-format sample are launch gate LG-04; business-day counting is A-38. |
| Q-25b | Amount mismatch and payment age rules | D — Recommended default awaiting approval | Verified < expected: cannot approve (reject with reason). Verified = expected: approve. Verified > expected: approve, store `excessPaisa`, no credit or refund. `paidAt` not in the future and not older than 30 days (config). | Prevents under-payment access and avoids inventing credit or refund handling; consistent with your "amount and reference checks". | business-rules BR-PAY-10/14, data-model §4.4, api-contracts §2.5, acceptance (AC-PAY-14/18/19) | 4 | **Yes — Phase 4** |
| Q-26 | Duplicate reference handling | D — Recommended default awaiting approval | Normalized reference unique across `pending` and `approved` payments platform-wide. A rejected reference may be resubmitted only by the same tenant; another tenant is refused and audit-flagged. | Stops the same transaction funding two tenants while allowing honest corrections; consistent with your "duplicate-payment safeguards". | business-rules BR-PAY-08, data-model §4.4, acceptance (AC-PAY-10/22) | 4 | **Yes — Phase 4** |
| Q-27 | Reports | L — Deferred to a later phase | Minimum set: fee collection summary, outstanding dues, occupancy, expenses summary, complaint counts; CSV export later. | Not needed before Phase 9. | api-contracts §2.10 | 9 | No |
| Q-28 | Hosting, environments, CI | R — Resolved by explicit project decision | **Approved:** local development first, then staging with automated checks. I recommend hosting and CI options, but nothing is purchased or deployed without your explicit approval, and the production provider is decided before launch (LG-08). | Your decision of 2026-10-17 (business decision 13). | architecture §18/21, business-rules BR-FIL-06, requirements NFR-OPS-02 | 1/10 | No. Provider and CI choices are launch gate LG-08; I owe you a verified options memo before then. |
| Q-29 | Tax and invoice format for SaaS receipts | R — Resolved by explicit project decision | **Approved:** PKR; configurable invoice/receipt templates; no invented tax rates and no claim of tax compliance; tax and legally required invoice fields are launch decisions requiring qualified local verification (LG-02). | Your decision of 2026-10-17 (business decision 14). | business-rules BR-PLN-07/BR-GEN-07, data-model §8.8, requirements FR-DOC-02, acceptance (AC-GEN-09) | 4/6/9 | No. Template scope: Q-40. Tax fields are launch gate LG-02. |
| Q-30 | MFA and password reset | D — Recommended default awaiting approval | TOTP MFA required for Super Admin, optional for Owner; password reset by email only. | Super Admin is the highest-impact account. | architecture §8, security T-15/T-64 | 2 | **Yes — Phase 2** |
| Q-31 | Multiple owners per tenant | L — Deferred to a later phase | One owner per tenant in v1; the schema leaves room for more later. | Not in the brief. | data-model §4.1 | 3 and later | No |
| Q-32 | Billing and support path after expiry | D — Recommended default awaiting approval | In-app support request (stored in `support_requests`, answered by Super Admin) plus contact details from config; no external ticketing. | Meets "safe billing/support path" with no extra vendor. | business-rules §7, data-model §3.9, api-contracts §2.4/2.5 | 4 | **Yes — Phase 4** |
| Q-33 | Reminder schedule | L — Deferred to a later phase | Banner shows the effective state at all times; scheduled reminders designed in Phase 9. | Needs notification channels first. | requirements FR-SUB-13 | 9 | No |
| Q-34 | When the trial starts | R — Resolved by explicit project decision | **Approved:** the 14-day trial starts after required verification and successful trial-eligibility checks — not at registration. This replaces the earlier recommendation (start at tenant creation). | Your decision of 2026-10-17 (subscription rules). | business-rules BR-TRL-03/BR-VER-06 and §5, data-model §4.3/4.6, acceptance (AC-TRL-01/08…12), roadmap Phase 3/4 | 3/4 | No. Details: Q-36 (which verification) and Q-37 (eligibility checks). |
| Q-35 | More than one pending subscription payment | D — Recommended default awaiting approval | One pending payment per tenant at a time. | Avoids confusing reviewers and duplicate extensions. | business-rules BR-PAY-09, data-model §4.4, acceptance (AC-PAY-11) | 4 | **Yes — Phase 4** |
| Q-36 | Trial start: which verification is required, and what a tenant may do before it | D — Recommended default awaiting approval | Both email and phone must be verified; tenant (hostel) verification is **not** required. Until the trial starts the tenant is `trial_pending`: the owner can verify, complete onboarding (tenant profile and the first branch), view billing and contact support, and can subscribe; staff, rooms, residents, bookings and fees are blocked. | Matches the payment-workflow rule (email and phone) and keeps tenant verification separate from the trial, as you require. | business-rules BR-TRL-03/10 and §7, requirements FR-AUTH-02, acceptance (AC-TRL-08/09) | 3/4 | **Yes — Phase 4** |
| Q-37 | Trial eligibility checks | D — Recommended default awaiting approval | One trial per tenant, per verified email address and per verified owner phone number (normalized, platform-wide). If a check fails the tenant stays `trial_pending` with a reason code, is told the trial is unavailable, and may still subscribe. Outcomes are audited. No manual override in v1. | Stops trial farming without inventing heavier identity checks. | business-rules BR-TRL-08, data-model §4.6 (`trial_claims`), security T-24, acceptance (AC-TRL-10/11) | 4 | **Yes — Phase 4** |
| Q-38 | Operations allowed while expired beyond recording payments | D — Recommended default awaiting approval | Only recording payments against existing issued vouchers (with receipt generation and download) is allowed. Reversing a payment is allowed only for payments recorded during the expired period, by the Owner, with a reason. Voucher issuance, adjustments, voids, check-in and check-out stay blocked. | Follows your "block new bookings and ordinary restricted operations" while allowing correction of entries made during expiry. | business-rules BR-EXP-05 and §7, api-contracts §2.7, acceptance (AC-EXP-10/12), security T-25 | 4/6 | **Yes — Phase 6**. Phase 4 builds the gate with this default. |
| Q-39 | CNIC and resident documents in v1 | D — Recommended default awaiting approval | CNIC number is an optional text field, never required by default and not requirable in v1, stored with field-level encryption when present. No CNIC image or other resident document upload in v1 (optional profile photo only); the private storage abstraction supports documents later. | Consistent with "not mandatory by default" and data minimization; avoids sensitive-document storage before legal review (LG-03). | business-rules BR-FIL-07, data-model §6.3/8.6, security T-60 | 5 | **Yes — Phase 5** |
| Q-40 | Scope of configurable invoice/receipt templates | D — Recommended default awaiting approval | Three documents: resident vouchers, resident receipts, subscription payment receipts. Layout is fixed; only text fields (business name, address/contact, footer note) and an optional logo (via the private file store) are editable. PKR only; no tax rate or tax field is computed or shown until launch verification (LG-02); subscription receipts say they are payment confirmations, not tax invoices. Owner edits resident-document templates; Super Admin edits the subscription-receipt template. | Meets "configurable templates" with the smallest safe surface and no invented tax content. | business-rules BR-PLN-07/BR-PAY-17, data-model §8.8, api-contracts §4b, acceptance (AC-PAY-25) | 4 (fixed default), 6, 9 (editing) | No. Phases 4 and 6 use fixed default templates; the editor arrives in Phase 9. |

## 8. Extra decision (not a Q/A item)

| ID | Topic | Class | Recommended default / decision | Reason | Affected documents | Phase | Blocks that phase? |
|---|---|---|---|---|---|---|---|
| E-01 | TypeScript for frontend and backend (ADR-002) | R — Resolved by explicit project decision | **Approved:** TypeScript for both frontend and backend. | Your decision of 2026-10-17 (technical decision 2). | architecture §2, ADR-002 | 1 | No |

## 9. Assumptions — decision register

Full wording of each assumption: [requirements.md §7](requirements.md). An assumption becomes policy only when this register says **Resolved**.

| ID | Topic | Class | Linked | Phase | Blocks that phase? |
|---|---|---|---|---|---|
| A-01 | Tenant → Branch hierarchy; trial = 1 branch | R — Resolved by explicit project decision | Q-01 | 3 | No. Approved with Q-01. |
| A-02 | Money stored as integer paisa (PKR as sole currency is approved) | D — Recommended default awaiting approval | Q-29 | 4 | **Yes — Phase 4**. PKR approved via Q-29; integer-paisa storage still awaits approval. |
| A-03 | Store UTC; display Asia/Karachi | D — Recommended default awaiting approval | — | 4 | **Yes — Phase 4** |
| A-04 | Short-lived access token plus rotating refresh cookie with reuse detection | D — Recommended default awaiting approval | — | 2 | **Yes — Phase 2** |
| A-05 | argon2id password hashing (bcrypt fallback) | D — Recommended default awaiting approval | — | 2 | **Yes — Phase 2** |
| A-06 | Plans and platform settings in the database, versioned and audited; env for secrets only | D — Recommended default awaiting approval | Q-04b | 4 | **Yes — Phase 4**. Consistent with your "do not hard-code prices" decision. |
| A-07 | Grace applies to paid periods only; unpaid trial → expired | D — Recommended default awaiting approval | Q-03 | 4 | **Yes — Phase 4**. Paid-only grace is supported by your rule; "trial has no grace" awaits approval. |
| A-08 | New period start rules by state (approval time or previous end) | D — Recommended default awaiting approval | Q-05 | 4 | **Yes — Phase 4**. Now also covers `trial_pending`. |
| A-09 | Access-after-expiry matrix | D — Recommended default awaiting approval | Q-09 | 4 | **Yes — Phase 4**. Revised to include fee recording (Q-09b decided). |
| A-10 | Super Admin has no routine tenant-data access; owner-granted time-boxed support access | D — Recommended default awaiting approval | Q-10 | 4 | **Yes — Phase 4** |
| A-11 | Soft delete only; no hard deletes through the app | D — Recommended default awaiting approval | — | 3 onward | No |
| A-12 | Consistent JSON response format, centralized error handling, request validation, consistent pagination | R — Resolved by explicit project decision | — | 1 | No. Approved scope only; defaults are A-12b. |
| A-12b | Pagination defaults (page size 20, max 100) and Idempotency-Key header on financial POSTs | D — Recommended default awaiting approval | A-12 | 1 (pagination), 4 (idempotency) | No. Phase 1 implements the numbers as configurable constants; confirm before Phase 4. |
| A-13 | Provider-independent interfaces; test outbox in dev/test (no code logging); 503 in production without a provider; local-disk file adapter disabled in production | D — Recommended default awaiting approval | Q-07 | 2 | **Yes — Phase 2**. Revised in v3: principle approved via Q-07; these implementation details await approval. |
| A-14 | Database region and backup tier chosen by you after verifying provider features and cost | L — Deferred to a later phase | Q-21, Q-28 | Before production | No. Launch gates LG-07 and LG-08. |
| A-15 | A user belongs to at most one tenant; a student to one branch at a time | D — Recommended default awaiting approval | Q-12 | 3 | **Yes — Phase 3** |
| A-16 | Proof files JPG/PNG/PDF, 5 MB, private | D — Recommended default awaiting approval | Q-22 | 4 | **Yes — Phase 4** |
| A-17 | Voucher and receipt numbers sequential per branch via atomic counters | D — Recommended default awaiting approval | Q-15 | 6 | **Yes — Phase 6** |
| A-18 | Normalized reference unique among pending and approved | D — Recommended default awaiting approval | Q-26 | 4 | **Yes — Phase 4** |
| A-19 | Active resident = `checked_in` | D — Recommended default awaiting approval | Q-08 | 5 | **Yes — Phase 5** |
| A-20 | Monorepo with separate frontend and backend applications and shared types/contracts where appropriate | R — Resolved by explicit project decision | — | 1 | No. Approved scope only; tooling details are A-20b. |
| A-20b | Use npm workspaces with `apps/api`, `apps/web`, `packages/contracts` | D — Recommended default awaiting approval | A-20 | 1 | **Yes — Phase 1**. To be confirmed with the Phase 1 compatibility memo; nothing is installed before approval. |
| A-21 | Vitest (unit), Supertest (API integration), Playwright (e2e); version compatibility verified before implementation | R — Resolved by explicit project decision | — | 1 | No. Approved scope only; mongodb-memory-server is A-21b. |
| A-21b | mongodb-memory-server running as a replica set for transaction tests | D — Recommended default awaiting approval | A-21 | 1 | **Yes — Phase 1**. To be confirmed with the Phase 1 compatibility memo. |
| A-22 | English-only UI in v1 | D — Recommended default awaiting approval | Q-23 | 1 | No |
| A-23 | OTP defaults: 6 digits, 10 min, 5 attempts, 60 s resend | D — Recommended default awaiting approval | Q-07 | 2 | **Yes — Phase 2** |
| A-24 | One pending subscription payment per tenant | D — Recommended default awaiting approval | Q-35 | 4 | **Yes — Phase 4** |
| A-25 | OWASP ASVS Level 2 as verification baseline (not a compliance claim) | D — Recommended default awaiting approval | — | 10 | No |
| A-26 | Approving an already-pending payment while suspended keeps status suspended | D — Recommended default awaiting approval | Q-10 | 4 | **Yes — Phase 4** |
| A-27 | Grace days snapshotted per period; trial has no grace | D — Recommended default awaiting approval | Q-05 | 4 | **Yes — Phase 4** |
| A-28 | Suspended owners cannot submit new payments | D — Recommended default awaiting approval | Q-10 | 4 | **Yes — Phase 4** |
| A-29 | Super Admin created only by bootstrap script; no default credentials | D — Recommended default awaiting approval | Q-10, Q-30 | 2 | **Yes — Phase 2** |
| A-30 | Phone uniqueness only for owner and super_admin | D — Recommended default awaiting approval | Q-12 | 3 | **Yes — Phase 3** |
| A-31 | Tenant-side audit viewing deferred; Super Admin only in v1 | L — Deferred to a later phase | Q-10 | 9 | No |
| A-32 | Drafts discarded by soft delete; void only when net payments = 0 | D — Recommended default awaiting approval | Q-15 | 6 | **Yes — Phase 6** |
| A-33 | `kind = payment/reversal` on payments and receipts | D — Recommended default awaiting approval | Q-15 | 6 | **Yes — Phase 6** |
| A-34 | Lockout defaults: 5 failures / 15 min, configurable | D — Recommended default awaiting approval | Q-30 | 2 | **Yes — Phase 2** |
| A-35 | Complaint defaults: 7-day reopen, 7-day auto-close, no priority/SLA/attachments | D — Recommended default awaiting approval | Q-18 | 7 | **Yes — Phase 7** |
| A-36 | `paidAt` not future, not older than 30 days (config) | D — Recommended default awaiting approval | Q-25b | 4 | **Yes — Phase 4** |
| A-37 | Student keeps read-only access after check-out until the owner archives | D — Recommended default awaiting approval | Q-12 | 5 | **Yes — Phase 5** |
| A-38 | Review-target indicator counts Mon–Fri business days (Asia/Karachi), no holiday calendar, display-only | D — Recommended default awaiting approval | Q-25 | 4 | **Yes — Phase 4** |

## 10. Questions for qualified local review before launch (LG-02, LG-03)

These are **questions, not answers**. This project makes no legal, tax or compliance claim; each item needs qualified local advice before launch.

1. Which privacy and data-protection obligations apply to resident, guardian and staff data, including residents who are minors?
2. Under what conditions, if any, may CNIC numbers or images be collected, and what purpose, consent and retention rules apply?
3. What consent notices and records are needed at resident and guardian onboarding?
4. How long may or must personal and financial records be retained, what deletion or correction rights apply, and how does that interact with the product rule that expiry never deletes data?
5. Are there restrictions on hosting or processing personal data outside Pakistan (database region choice)?
6. Which invoice/receipt fields are legally required for SaaS subscriptions and for resident fees, and do any tax registrations or rates apply?
7. Does manually recording EasyPaisa or cash receipts create obligations for the platform operator or hostel owners?
8. Which terms of service, privacy policy and acceptable-use texts are needed, and who is the data controller and who the processor?
9. What breach-notification and incident-handling duties apply?
10. Are there rules for sending SMS or email (consent, sender registration)?
11. Is the "1–2 business-day review target, not a guarantee" wording sufficient for owners?
12. Are there child-protection or consent rules for student and guardian documents?

## 11. Reconciliation log

### 11a. v3 — contradictions created or exposed by your decisions

| # | Contradiction or gap | Fix | Documents changed |
|---|---|---|---|
| 1 | Docs said the trial starts at tenant creation without verification (Q-34 default, BR-VER-06, AC-TRL-01, FR-AUTH-02, roadmap) — your rule says it starts after required verification and eligibility checks | New sixth state `trial_pending` and transitions T1/T1b/T2b; BR-TRL-03/08/09/10; `trial_claims`; Q-34 resolved; Q-36/Q-37 raised | business-rules, requirements, data-model, api-contracts, architecture, security, acceptance, roadmap |
| 2 | Access matrix and AC-EXP-02 blocked every write after expiry — your decision allows recording payments against existing dues | New gate class `collect`; BR-EXP-05/06; six-column matrix; AC-EXP-09…12; Q-38 raised | business-rules, api-contracts, architecture, acceptance, security (T-25) |
| 3 | Docs said CNIC is not collected in v1 — your decision says "not mandatory by default" | CNIC is an optional field; Q-39 raised for required/image/document questions | business-rules, data-model, security |
| 4 | Docs said a subscription confirmation is not an invoice and defined no receipt — your decision asks for configurable invoice/receipt templates | BR-PLN-07/BR-PAY-17, `document_templates`, subscription receipt endpoint, FR-DOC-02/FR-SUB-15; Q-40 raised | business-rules, data-model, api-contracts, requirements |
| 5 | A-13 used a console adapter that would print codes (conflicts with "no OTPs in logs" and the new "no delivery claims") | In-memory test outbox, `deliveryStatus`, AC-AUTH-10/11, T-26 | business-rules, requirements, api-contracts, architecture, security, acceptance |
| 6 | Your Q-22 decision names "student documents"; docs modeled only proofs and photos | `resident_document` purpose exists only if Q-39 allows; AC-FIL-06 | data-model, acceptance |
| 7 | Docs said the review SLA is an operational commitment outside code — your decision adds a configurable 1–2 business-day target | BR-PAY-15 (display-only, not a guarantee), A-38, AC-PAY-24/26 | business-rules, data-model, api-contracts, acceptance |
| 8 | Three approvals bundled unapproved specifics (A-12 page sizes/Idempotency-Key, A-20 npm workspaces/folders, A-21 mongodb-memory-server) | Split into A-12b, A-20b, A-21b; approved scope recorded separately | requirements, register |
| 9 | "Owners/accountants" names a role the docs never defined | Mapped to Owner plus staff holding `fees.collect`; preset contents stay under Q-13 | business-rules, register |
| 10 | "Tenant verification" (your wording) vs "hostel verification" (docs) | Unified as tenant (hostel) verification, tenant-level | business-rules, data-model |
| 11 | "Restore test before production" vs your "periodic restore tests" | BR-FIL-05 updated | business-rules |
| 12 | Environments said staging/production were deferred; your decision sets local → staging with automated checks | Architecture §18 updated | architecture |
| 13 | A-14 and Q-04b had been classed "requires your decision" | Reclassified: mechanism resolved, residual values/choices recorded as launch gates | register |
| 14 | Roadmap and acceptance counts changed | 160 criteria; 68 FR; 19 NFR; 43 question entries; 41 assumptions | all |

### 11b. v2 — earlier reconciliation (kept for history)

| # | Contradiction or gap found | Fix |
|---|---|---|
| 1 | Roadmap Phase 3 created the trial subscription, but subscriptions are a Phase 4 module | Phase 3 creates the tenant only (superseded in detail by 11a-1) |
| 2 | Phase 3 exit listed AC-AUTH-09, which needs subscription state | Moved to Phase 4 |
| 3 | Phase 4 exit used wildcards that included criteria needing later phases | Explicit criterion-to-phase map (142 criteria at v2; now 160) |
| 4 | Phase 4 promised an "export request stub" | Export is Phase 9; `501 NOT_IMPLEMENTED` before then |
| 5 | Suspended owner both "submit" and "view only" | Split rows; A-28; `billing_write` class |
| 6 | Grace snapshot vs live config unresolved | Snapshot per period (A-27) |
| 7 | T4 referenced a non-existent rule | Points to §5.5 |
| 8 | First paid period start undefined | §5.5 start-rule table and vectors V1–V8 |
| 9–12 | Draft discard, void rule, payment/receipt kinds, owner audit viewing undefined | A-32, A-33, A-31 |
| 13–18 | `support_requests`, student `residentId`, phone uniqueness, complaint attachments, Super Admin keys, A-26 vs submission | Resolved in data-model/api/architecture/business-rules |
| 19–24 | Reference reuse, amount mismatch, non-measurable criteria, 50-vs-55 threat count, unverified Atlas claim, audit-read accountability | Resolved; criteria rewritten |


## 12. Remaining open items — exact text

Snapshot at 2026-10-17 (v3). **32 questions and 37 assumptions are still open** (classes D and L; none is class N). Question and assumption wording is copied verbatim from [requirements.md](requirements.md); defaults are copied verbatim from §7. Items marked R above are not repeated.

### 12a. Questions

**Q-02 — What tenant (hostel) verification involves and gates** (D — Recommended default awaiting approval; phase 3 (status), 4 (review); blocks: No)
- Question (exact): What does it involve (documents? who reviews — Super Admin?) and what, if anything, does it gate? The brief only requires email+phone before payment.
- Recommended default (exact): A status badge (unverified, pending_review, verified, rejected). Super Admin with `hostel.verify` reviews manually and records a reason. It gates **nothing** in v1. No KYC or legal claim.

**Q-03 — Grace period for the trial** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**. Partly supported by your paid-subscription grace rule.)
- Question (exact): Does the trial get a grace period? What state does a tenant enter when the trial ends unpaid?
- Recommended default (exact): No grace for the trial. An unpaid trial becomes `expired` at `trialEndsAt`; the owner can pay at any time (expired → active).

**Q-04 — Meaning of monthly and yearly** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Question (exact): Is "monthly" a calendar month or 30 days? "Yearly" 365 days or calendar year? Is there a yearly discount? Do plans differ in limits (residents, branches, staff)?
- Recommended default (exact): Calendar month / calendar year in Asia/Karachi; if the day does not exist use the month's last day; period end is exclusive; anchor-day drift after a clamped month is accepted in v1. A yearly discount is just a different configured price.

**Q-05 — Renewal and grace-period calculations** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Question (exact): When payment is approved during `active` or `grace`, does the new period start at the old period end (no lost days) or at approval time? After full expiry?
- Recommended default (exact): New period starts at approval time from `trial_pending`, `trialing` or `expired`; at the previous period end from `active` or `grace` (early renewals stack, no cap in v1). Grace days are snapshotted into each period (A-27).

**Q-06 — Plan changes, proration, refunds** (L — Deferred to a later phase; phase 4 (v1 rule); later for more; blocks: No)
- Question (exact): Mid-term upgrade/downgrade, proration, refunds, and what happens if a downgrade leaves the tenant above the new limits.
- Recommended default (exact): v1 has no mid-term plan change, proration or refunds. The plan is chosen on each payment. If a lower plan leaves the tenant over its limits, data is kept and only new additions are blocked.

**Q-08 — Definition and enforcement of "active resident"** (D — Recommended default awaiting approval; phase 5; blocks: **Yes — Phase 5**)
- Question (exact): Is it residents with status checked-in only, or also reserved/booked? Is the limit enforced at booking, at check-in, or both?
- Recommended default (exact): Active = booking `checked_in`. The limit is enforced at check-in (409 `PLAN_LIMIT_REACHED`); reserved bookings do not count.

**Q-09 — Access after expiry (staff, students, owner)** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**. Staff and student rows still need your approval.)
- Question (exact): After expiry: can staff log in (read-only?) Can students still view/download vouchers and receipts? (Proposed defaults in A-09.)
- Recommended default (exact): Matrix in business-rules §7: owner keeps billing, support and read-only historical data; staff read-only on assigned scope; students read-only on own vouchers, receipts, balance and profile; new operational writes blocked; recording payments against existing dues allowed (decided in Q-09b); nothing deleted.

**Q-10 — Super Admin power, permission levels, approval controls** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Question (exact): Can Super Admin view tenant operational data (residents, fees)? Are there multiple platform-staff levels (e.g., reviewer vs. config admin)? Is two-person approval needed above an amount?
- Recommended default (exact): Six platform keys: `payments.review`, `config.write`, `tenants.suspend`, `hostel.verify`, `audit.read`, `support.access`. No routine access to tenant operational data; support access needs an owner-granted, read-only, time-boxed grant. Reviewer cannot review own submission. Two-person approval off in v1. Audit reads are audited.

**Q-11 — Export, retention and deletion** (L — Deferred to a later phase; phase 9; blocks: No)
- Question (exact): After expiry: export format (CSV/PDF/JSON), scope, and whether there is ever a deletion path (e.g., on owner request after N months). Brief says only "no deletion on expiry".
- Recommended default (exact): No deletion path in v1. Owner-triggered JSON/CSV export is built in Phase 9 (returns 501 until then). Phase 4's data-access path is read-only access plus support.

**Q-12 — Student identity and account activation** (D — Recommended default awaiting approval; phase 3 (schema), 5 (student invites); blocks: **Yes — Phase 3**)
- Question (exact): Who creates student accounts (owner/staff invitation)? Login identifier (email, phone, CNIC)? Can a student exist in more than one hostel/tenant?
- Recommended default (exact): Students exist only through an invitation from Owner or staff with `residents.write`, bound server-side to an existing resident. Login is email. One account ↔ one resident. Phone verification not required for students. After check-out: read-only until the owner archives the resident.

**Q-13 — Staff roles and branch-level permissions** (D — Recommended default awaiting approval; phase 3; blocks: **Yes — Phase 3**. Your Q-09b text says "owners/accountants"; I map that to Owner plus staff holding `fees.collect`. An "accountant" preset is not defined until you approve this.)
- Question (exact): Fixed roles (e.g., Warden, Accountant) or custom permission sets? Per-branch assignment?
- Recommended default (exact): Permission keys with optional presets; staff assigned to at least one branch; permissions apply uniformly to all assigned branches; Owner holds everything; only Owner edits permissions. Preset contents are illustrative until you approve.

**Q-14 — How resident fees are collected** (D — Recommended default awaiting approval; phase 6; blocks: **Yes — Phase 6**)
- Question (exact): Are resident fee payments recorded **manually by staff only** (cash/bank/EasyPaisa received outside the system), or can students also submit payment proofs or pay online?
- Recommended default (exact): Recorded manually by Owner or staff with `fees.collect`. Students cannot pay online or submit proofs in v1. No gateway or EasyPaisa integration for resident fees; `method` is just a label.

**Q-15 — Fee structure details** (D — Recommended default awaiting approval; phase 6; blocks: **Yes — Phase 6**)
- Question (exact): Components (rent, mess, security deposit, utilities), cadence, late fees, discounts, voucher numbering format.
- Recommended default (exact): Fixed-amount components with labels; no automatic late fees; discounts and penalties as manual adjustment lines; voucher numbers sequential per branch.

**Q-16 — Security deposits and refunds** (L — Deferred to a later phase; phase 6 and later; blocks: No)
- Question (exact): How are security deposits and refunds on check-out handled?
- Recommended default (exact): A deposit is an ordinary voucher component; no automated refund workflow in v1.

**Q-17 — Overpayment and advance credit** (D — Recommended default awaiting approval; phase 6; blocks: **Yes — Phase 6**)
- Question (exact): Are advance payments / credit balances allowed?
- Recommended default (exact): Blocked: a payment cannot exceed the voucher balance; no credit balances in v1.

**Q-18 — Complaint categories, SLA, attachments, reopen and auto-close** (D — Recommended default awaiting approval; phase 7; blocks: **Yes — Phase 7**)
- Question (exact): Categories, priority, SLA/escalation, attachments, reopen window, auto-close timeout.
- Recommended default (exact): Tenant-configurable category list (default General); no priority, SLA timers, escalation or attachments in v1; reopen window 7 days; auto-close 7 days after resolved without response (both configurable).

**Q-19 — Leave approval, fee effect, visitor log scope** (D — Recommended default awaiting approval; phase 7/8; blocks: **Yes — Phase 7**)
- Question (exact): Who approves leave? Does leave affect fees? Visitor log: pre-approved by students, or walk-in log by staff only?
- Recommended default (exact): Owner or staff with `leave.review` approves; leave has no fee effect in v1; visitors are logged by staff only with no student pre-registration.

**Q-20 — Notification channels** (L — Deferred to a later phase; phase 9; blocks: No)
- Question (exact): Channels (in-app, email, SMS, WhatsApp) and cost approval.
- Recommended default (exact): In-app only in v1. Email/SMS only after provider approval.

**Q-23 — Languages** (D — Recommended default awaiting approval; phase 1; blocks: No)
- Question (exact): English only, or Urdu/RTL in v1?
- Recommended default (exact): English only in v1; strings externalized so Urdu/RTL can be added later.

**Q-25b — Amount mismatch and payment age rules** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Question (exact): Rules when verified amount differs from expected, and the maximum age/future tolerance of the stated payment time.
- Recommended default (exact): Verified < expected: cannot approve (reject with reason). Verified = expected: approve. Verified > expected: approve, store `excessPaisa`, no credit or refund. `paidAt` not in the future and not older than 30 days (config).

**Q-26 — Duplicate reference handling** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Question (exact): Must a transaction reference be unique **platform-wide** (proposed) or only per tenant? May a *rejected* reference be resubmitted?
- Recommended default (exact): Normalized reference unique across `pending` and `approved` payments platform-wide. A rejected reference may be resubmitted only by the same tenant; another tenant is refused and audit-flagged.

**Q-27 — Reports** (L — Deferred to a later phase; phase 9; blocks: No)
- Question (exact): Which reports and export formats (PDF/CSV/Excel)?
- Recommended default (exact): Minimum set: fee collection summary, outstanding dues, occupancy, expenses summary, complaint counts; CSV export later.

**Q-30 — MFA and password reset** (D — Recommended default awaiting approval; phase 2; blocks: **Yes — Phase 2**)
- Question (exact): Mandatory MFA for Super Admin/Owner? Password reset channel (email only, or phone)?
- Recommended default (exact): TOTP MFA required for Super Admin, optional for Owner; password reset by email only.

**Q-31 — Multiple owners per tenant** (L — Deferred to a later phase; phase 3 and later; blocks: No)
- Question (exact): Can a tenant have multiple owners/co-owners or a separate billing contact?
- Recommended default (exact): One owner per tenant in v1; the schema leaves room for more later.

**Q-32 — Billing and support path after expiry** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Question (exact): What is the billing/support channel after expiry (in-app support ticket, email, phone)?
- Recommended default (exact): In-app support request (stored in `support_requests`, answered by Super Admin) plus contact details from config; no external ticketing.

**Q-33 — Reminder schedule** (L — Deferred to a later phase; phase 9; blocks: No)
- Question (exact): Reminder schedule before trial/period/grace end.
- Recommended default (exact): Banner shows the effective state at all times; scheduled reminders designed in Phase 9.

**Q-35 — More than one pending subscription payment** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Question (exact): May an owner have more than one pending subscription payment at once (proposed: no — A-24)?
- Recommended default (exact): One pending payment per tenant at a time.

**Q-36 — Trial start: which verification is required, and what a tenant may do before it** (D — Recommended default awaiting approval; phase 3/4; blocks: **Yes — Phase 4**)
- Question (exact): Which verifications are "required" before the trial starts — email, phone, both, and/or tenant (hostel) verification? What may an owner do while the trial has not started?
- Recommended default (exact): Both email and phone must be verified; tenant (hostel) verification is **not** required. Until the trial starts the tenant is `trial_pending`: the owner can verify, complete onboarding (tenant profile and the first branch), view billing and contact support, and can subscribe; staff, rooms, residents, bookings and fees are blocked.

**Q-37 — Trial eligibility checks** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Question (exact): Which "trial eligibility checks" must succeed before the trial starts (for example one trial per tenant, per verified email, per verified phone)? What happens when a check fails, and can anyone override it?
- Recommended default (exact): One trial per tenant, per verified email address and per verified owner phone number (normalized, platform-wide). If a check fails the tenant stays `trial_pending` with a reason code, is told the trial is unavailable, and may still subscribe. Outcomes are audited. No manual override in v1.

**Q-38 — Operations allowed while expired beyond recording payments** (D — Recommended default awaiting approval; phase 4/6; blocks: **Yes — Phase 6**. Phase 4 builds the gate with this default.)
- Question (exact): While a subscription is expired, beyond recording payments against existing dues, which operations stay allowed: reversing a payment recorded during expiry, issuing vouchers, adjustments, voids, check-out, receipt generation?
- Recommended default (exact): Only recording payments against existing issued vouchers (with receipt generation and download) is allowed. Reversing a payment is allowed only for payments recorded during the expired period, by the Owner, with a reason. Voucher issuance, adjustments, voids, check-in and check-out stay blocked.

**Q-39 — CNIC and resident documents in v1** (D — Recommended default awaiting approval; phase 5; blocks: **Yes — Phase 5**)
- Question (exact): May CNIC be collected as an optional field only, can an owner make it required, and are CNIC images or other resident documents uploadable in v1?
- Recommended default (exact): CNIC number is an optional text field, never required by default and not requirable in v1, stored with field-level encryption when present. No CNIC image or other resident document upload in v1 (optional profile photo only); the private storage abstraction supports documents later.

**Q-40 — Scope of configurable invoice/receipt templates** (D — Recommended default awaiting approval; phase 4 (fixed default), 6, 9 (editing); blocks: No. Phases 4 and 6 use fixed default templates; the editor arrives in Phase 9.)
- Question (exact): Which documents use configurable invoice/receipt templates (resident vouchers, resident receipts, subscription payment receipts), what is configurable, and who edits each template?
- Recommended default (exact): Three documents: resident vouchers, resident receipts, subscription payment receipts. Layout is fixed; only text fields (business name, address/contact, footer note) and an optional logo (via the private file store) are editable. PKR only; no tax rate or tax field is computed or shown until launch verification (LG-02); subscription receipts say they are payment confirmations, not tax invoices. Owner edits resident-document templates; Super Admin edits the subscription-receipt template.

### 12b. Assumptions

**A-02** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**. PKR approved via Q-29; integer-paisa storage still awaits approval.)
- Assumption (exact): Money is stored as **integer paisa**; no floating point. (PKR as the only currency was approved 2026-10-17; the integer-paisa storage detail still awaits approval.)

**A-03** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Assumption (exact): All timestamps stored in UTC; displayed in Asia/Karachi (UTC+5, no DST).

**A-04** (D — Recommended default awaiting approval; phase 2; blocks: **Yes — Phase 2**)
- Assumption (exact): Short-lived access token (~15 min) + rotating refresh token in `HttpOnly; Secure; SameSite` cookie with reuse detection.

**A-05** (D — Recommended default awaiting approval; phase 2; blocks: **Yes — Phase 2**)
- Assumption (exact): Passwords hashed with **argon2id** (bcrypt as fallback if argon2 is unavailable).

**A-06** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**. Consistent with your "do not hard-code prices" decision.)
- Assumption (exact): Plans and platform settings live in MongoDB (`plans`, `platform_config`), edited by authorized Super Admin, versioned and audited; env vars hold secrets only.

**A-07** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**. Paid-only grace is supported by your rule; "trial has no grace" awaits approval.)
- Assumption (exact): Grace period applies to **paid** periods only; unpaid trial end moves directly to `expired` unless you decide otherwise.

**A-08** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**. Now also covers `trial_pending`.)
- Assumption (exact): New period start: from `trial_pending`, `trialing` or `expired` → **approval time**; from `active` or `grace` → the **previous period end** (early renewals stack).

**A-09** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**. Revised to include fee recording (Q-09b decided).)
- Assumption (exact): Access after expiry per business-rules §7 (owner: billing/support/read-only/export; staff: read-only; students: read-only own vouchers/receipts/profile; plus recording payments against existing dues, approved via Q-09b).

**A-10** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Assumption (exact): Super Admin has **no routine access** to tenant operational data. Support access requires a time-boxed, audited, owner-consented grant.

**A-11** (D — Recommended default awaiting approval; phase 3 onward; blocks: No)
- Assumption (exact): Soft-delete only for operational records; no hard deletes through the application.

**A-12b** (D — Recommended default awaiting approval; phase 1 (pagination), 4 (idempotency); blocks: No. Phase 1 implements the numbers as configurable constants; confirm before Phase 4.)
- Assumption (exact): Pagination defaults: page size 20, max 100 (cursor for large collections); `Idempotency-Key` header on financial POSTs.

**A-13** (D — Recommended default awaiting approval; phase 2; blocks: **Yes — Phase 2**. Revised in v3: principle approved via Q-07; these implementation details await approval.)
- Assumption (exact): Email/SMS/storage sit behind provider-independent interfaces and the system never claims delivery without a configured provider (approved via Q-07). In development/test only, messages go to an in-memory test outbox (never to logs); in production with no provider the send endpoints return `503 PROVIDER_NOT_CONFIGURED`; the local-disk file adapter is hard-disabled in production. The test-outbox and production-disable details await approval.

**A-14** (L — Deferred to a later phase; phase Before production; blocks: No. Launch gates LG-07 and LG-08.)
- Assumption (exact): Single MongoDB Atlas region (to be chosen by you); backup capabilities and cost depend on the cluster tier — to be verified and approved before any paid tier is used.

**A-15** (D — Recommended default awaiting approval; phase 3; blocks: **Yes — Phase 3**)
- Assumption (exact): A user account belongs to **at most one tenant**; a student belongs to one branch at a time.

**A-16** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Assumption (exact): Payment proof uploads: JPG/PNG/PDF, max 5 MB, stored privately, served only via authorized endpoint.

**A-17** (D — Recommended default awaiting approval; phase 6; blocks: **Yes — Phase 6**)
- Assumption (exact): Voucher and receipt numbers are sequential per branch via atomic counters.

**A-18** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Assumption (exact): Transaction references are normalized (trim, case-fold) and unique platform-wide among `pending` and `approved` payments.

**A-19** (D — Recommended default awaiting approval; phase 5; blocks: **Yes — Phase 5**)
- Assumption (exact): "Active resident" = booking status `checked_in`.

**A-20b** (D — Recommended default awaiting approval; phase 1; blocks: **Yes — Phase 1**. To be confirmed with the Phase 1 compatibility memo; nothing is installed before approval.)
- Assumption (exact): Use npm workspaces with `apps/api`, `apps/web`, and `packages/contracts`.

**A-21b** (D — Recommended default awaiting approval; phase 1; blocks: **Yes — Phase 1**. To be confirmed with the Phase 1 compatibility memo.)
- Assumption (exact): `mongodb-memory-server` runs as a replica set so transaction tests can run.

**A-22** (D — Recommended default awaiting approval; phase 1; blocks: No)
- Assumption (exact): English-only UI in v1, strings externalized to ease Urdu later.

**A-23** (D — Recommended default awaiting approval; phase 2; blocks: **Yes — Phase 2**)
- Assumption (exact): OTP defaults: 6 digits, 10-minute expiry, 5 attempts, 60-second resend cooldown — all configurable.

**A-24** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Assumption (exact): One pending subscription payment per tenant at a time.

**A-25** (D — Recommended default awaiting approval; phase 10; blocks: No)
- Assumption (exact): OWASP ASVS Level 2 used as the security verification target.

**A-26** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Assumption (exact): If a payment that was already `pending` is approved while the tenant is `suspended`, the period and dates are recorded but status stays `suspended` until Super Admin lifts it.

**A-27** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Assumption (exact): Grace days are **snapshotted into each period when it is created** (`graceDaysSnapshot`); later config changes do not alter an existing period's grace end. The trial has no grace (A-07).

**A-28** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Assumption (exact): While `suspended`, the owner may view billing but **cannot submit new payments** (contact support instead).

**A-29** (D — Recommended default awaiting approval; phase 2; blocks: **Yes — Phase 2**)
- Assumption (exact): Super Admin accounts are created only via an out-of-band bootstrap script with env-supplied secrets; no default credentials; no public registration.

**A-30** (D — Recommended default awaiting approval; phase 3; blocks: **Yes — Phase 3**)
- Assumption (exact): `users.phone` uniqueness is enforced only for `owner` and `super_admin` (OTP identity); not for staff/students (a guardian's or shared phone is common).

**A-31** (L — Deferred to a later phase; phase 9; blocks: No)
- Assumption (exact): Tenant-side audit-log viewing is **not in v1**; only Super Admin (`audit.read`) views audit logs.

**A-32** (D — Recommended default awaiting approval; phase 6; blocks: **Yes — Phase 6**)
- Assumption (exact): Draft vouchers are discarded by **soft delete**. An issued voucher can be voided only when its net payments are zero (reverse payments first).

**A-33** (D — Recommended default awaiting approval; phase 6; blocks: **Yes — Phase 6**)
- Assumption (exact): `fee_payments.kind` and `receipts.kind` are `payment` or `reversal`; a reversal creates a linked credit-note-style receipt.

**A-34** (D — Recommended default awaiting approval; phase 2; blocks: **Yes — Phase 2**)
- Assumption (exact): Auth abuse defaults (configurable): 5 failed logins per account in 15 minutes triggers temporary lockout with backoff; OTP defaults per A-23.

**A-35** (D — Recommended default awaiting approval; phase 7; blocks: **Yes — Phase 7**)
- Assumption (exact): Complaint defaults (configurable per tenant): reopen window 7 days; auto-close 7 days after `resolved` without student response; no priority/SLA timers/attachments in v1.

**A-36** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Assumption (exact): `paidAt` on a subscription payment must not be in the future (small clock-skew tolerance) and not older than `maxPaymentAgeDays` (config default 30).

**A-37** (D — Recommended default awaiting approval; phase 5; blocks: **Yes — Phase 5**)
- Assumption (exact): Student account lifecycle: after check-out the student keeps **read-only** access to own vouchers/receipts/balance until the owner archives the resident; archiving disables login.

**A-38** (D — Recommended default awaiting approval; phase 4; blocks: **Yes — Phase 4**)
- Assumption (exact): The review-target indicator counts business days as Monday–Friday in Asia/Karachi with no holiday calendar in v1; it is display-only and never approves or rejects a payment.

## 13. How to answer

A short reply is enough, for example:

> Approve all recommended defaults except: Q-03 trial has a 3-day grace = yes; Q-38 allow check-out while expired; Q-39 CNIC can be required by the owner. A-20b and A-21b approved.

Anything you do not mention stays **proposed**, not approved. Launch gates (§5) are never approved by silence.

