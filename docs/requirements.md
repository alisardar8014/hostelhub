# HostelHub — Requirements (Phase 0)

| Field | Value |
|---|---|
| Status | **DRAFT v3 — updated with your 2026-10-17 decisions; awaiting final Phase 0 approval. No application code exists and no tests have been run.** |
| Phase | 0 (planning only) |
| Last updated | 2026-10-17 (v2 reconciliation) |
| Related docs | **[decision-register](decision-register.md) (single source of truth for the status of every Q-/A- item)** · [business-rules](business-rules.md) · [architecture](architecture.md) · [data-model](data-model.md) · [api-contracts](api-contracts.md) · [security-threat-model](security-threat-model.md) · [acceptance-criteria](acceptance-criteria.md) · [implementation-roadmap](implementation-roadmap.md) |

**Document conventions**
- `FR-*` functional requirement, `NFR-*` non-functional requirement, `BR-*` business rule, `AC-*` acceptance criterion.
- **[DECIDED]** = approved by you in the 2026-10-17 decision message (recorded in [decision-register.md](decision-register.md)).
- `Q-*` = **open question / ambiguity** (needs a human decision). `A-*` = **assumption** (a proposed default that is *not* approved policy until you confirm it).
- The **status** of each `Q-*`/`A-*` item (resolved / recommended default awaiting approval / requires your decision / deferred) lives only in [decision-register.md](decision-register.md). This file keeps the original wording; if the two ever disagree, the register wins.
- Anything marked **[STATED]** comes directly from the project brief. Anything marked **[PROPOSED]** is my suggestion and must be approved before implementation.

---

## 1. Purpose and scope

HostelHub is a **multi-tenant hostel-management SaaS for Pakistan**. Hostel owners (tenants) subscribe to the platform and use it to run one or more hostel branches: rooms/beds, residents, bookings, fees, complaints, notices, and reports. Residents (students) get a self-service portal. The platform operator (Super Admin) manages tenants, plans, subscriptions, and manual payment reviews.

**In scope for the product:** everything listed in section 3.
**Out of scope for Phase 0:** any application code, deployment, paid services, or production changes.

**No legal or compliance guarantees.** These documents describe technical and operational controls only. They do **not** claim compliance with any Pakistani law, tax rule, or data-protection regime, and they do not define EasyPaisa integration, payment credentials, provider credentials, or subscription prices. Those items are decisions for you; the ones deferred to launch are listed as **launch gates** (LG-01…LG-08) in the register and are **not** approved.

### Repository inspection result (Phase 0, step 1)
The workspace was inspected read-only (`pwd`, `ls -la` of the working directory, upload and output folders, `git rev-parse`, `node -v`, `npm -v`).
- No existing source tree, no `package.json`, and **no git repository** were found.
- Node.js `v22.22.2` and npm `10.9.7` are available in the working environment.
- Conclusion: confirmed greenfield. Nothing was assumed from prior work.

## 2. Roles

Role names used throughout: **Super Admin**, **Hostel Owner** (written "Owner" in tables), **Warden/Staff** (written "Staff"), **Student** (the portal user linked to a *resident* record).

| # | Role | Scope | Summary |
|---|---|---|---|
| R1 | **Super Admin** | Platform-wide | Manages tenants, plans, platform configuration, subscription payment reviews, and audit logs. Does **not** routinely access tenant operational data (see A-10, Q-10). |
| R2 | **Owner** | One tenant (all its branches) | Onboards, manages hostel branches, staff, billing/subscription, and has full operational control within the tenant. |
| R3 | **Staff / Warden** | One tenant, assigned branch(es) | Performs operations permitted by backend-enforced permissions (complaints, leave, visitors, notices, etc.). |
| R4 | **Student (Resident)** | Own records only | Views own vouchers/balance/receipts, files complaints, requests leave, reads notices, manages own profile. |

## 3. Functional requirements

Phase column maps to [implementation-roadmap](implementation-roadmap.md). Status of every item is currently **Planned**.

### 3.1 Identity, authentication, verification
| ID | Requirement | Source | Phase |
|---|---|---|---|
| FR-AUTH-01 | Email + password login for all four roles with secure password hashing. | [STATED] | 2 |
| FR-AUTH-02 | Owner self-registration creates a tenant (Phase 3). The 14-day trial does **not** start at registration: it starts after required verification and successful trial-eligibility checks (Phase 4); until then the tenant is `trial_pending`. | [STATED] (trial) / [DECIDED] (trigger — Q-34); details Q-36/Q-37 | 3 → 4 |
| FR-AUTH-03 | Email verification and phone verification are tracked independently on the account. | [STATED] | 2 |
| FR-AUTH-04 | Subscription payment submission is **blocked** until both email and phone are verified (enforced server-side). | [STATED] | 4 |
| FR-AUTH-05 | Account verification, hostel verification, and subscription state are three separate fields with independent lifecycles. | [STATED] | 3–4 |
| FR-AUTH-06 | Password reset, logout, session revocation. | [PROPOSED] | 2 |
| FR-AUTH-07 | Staff and student accounts are created by single-use, expiring invitation (no public self-signup for these roles). Staff invitations: Phase 3. Student invitations: Phase 5. | [PROPOSED] (Q-12) | 3 / 5 |
| FR-AUTH-08 | Email and SMS use provider-independent interfaces; the system never claims a message was sent or delivered without a configured provider, and invents no credentials. | [DECIDED] (Q-07) | 2 |

### 3.2 Tenant, hostel, and branch management
| ID | Requirement | Source | Phase |
|---|---|---|---|
| FR-TEN-01 | Owner onboarding wizard: owner profile → hostel/branch details. | [STATED] | 3 |
| FR-TEN-02 | Owner can create and manage branches, subject to plan/trial limits (trial: 1 branch). | [STATED] | 3 |
| FR-TEN-03 | Hostel verification status is tracked separately from account and subscription state. | [STATED] | 3 |
| FR-TEN-04 | Super Admin can list/search tenants and view tenant status, subscription state, and verification state. | [STATED] | 4 |
| FR-TEN-05 | Super Admin can suspend/unsuspend a tenant with a mandatory reason (audited). | [PROPOSED] | 4 |

### 3.3 Staff and permissions
| ID | Requirement | Source | Phase |
|---|---|---|---|
| FR-STF-01 | Owner invites staff by email/phone; invitation is single-use and expiring. | [STATED] (invitations) | 3 |
| FR-STF-02 | Staff permissions are enforced by the backend on every request, never by the UI alone. | [STATED] | 3 |
| FR-STF-03 | Staff can be assigned to specific branches; access is limited to assigned branches. | [PROPOSED] (Q-13) | 3 |
| FR-STF-04 | Owner can change a staff member's permissions, deactivate, or remove them; sessions are revoked on deactivation. | [PROPOSED] | 3 |

### 3.4 Subscription and billing (SaaS)
| ID | Requirement | Source | Phase |
|---|---|---|---|
| FR-SUB-01 | Monthly and yearly plans; plans, prices, limits, and payment instructions are configuration-driven. | [STATED] | 4 |
| FR-SUB-02 | Default 14-day trial limited to 20 active residents and one branch; all trial limits configurable. The trial starts only after required verification and successful eligibility checks (FR-AUTH-02). | [STATED] / [DECIDED] | 4 |
| FR-SUB-03 | Six subscription states (`trial_pending`, `trialing`, `active`, `grace`, `expired`, `suspended`) and allowed transitions as defined in business-rules §5. | [STATED] (states) / [PROPOSED] (names) | 4 |
| FR-SUB-04 | Manual EasyPaisa workflow: owner submits transaction reference, payment time, optional proof. | [STATED] | 4 |
| FR-SUB-05 | A pending payment never grants paid access. | [STATED] | 4 |
| FR-SUB-06 | Only an authorized Super Admin can approve or reject; reviewer, timestamp, amount, reference, and decision reason are stored. | [STATED] | 4 |
| FR-SUB-07 | Duplicate transaction approval and duplicate subscription extension are impossible (DB-level guarantee, not just UI). | [STATED] | 4 |
| FR-SUB-08 | Grace period defaults to 3 days and is configurable. | [STATED] | 4 |
| FR-SUB-09 | Expiry never deletes data. | [STATED] | 4 |
| FR-SUB-10 | After expiry, safe billing/support and authorized data-access paths remain available (matrix in business-rules §7), **and authorized owners/accountants may still record legitimate payments against existing resident dues (audited; FR-FEE-07)** while new bookings and ordinary operations stay blocked. Phase 4 delivers billing, support requests, and **read-only access**; the owner-triggered data **export** is delivered in Phase 9 and returns `501 NOT_IMPLEMENTED` until then (no fake success). | [STATED] | 4 (read-only/support), 9 (export) |
| FR-SUB-11 | The system never collects EasyPaisa PINs, passwords, or OTPs; UI warns owners not to share them. | [STATED] | 4 |
| FR-SUB-12 | Subscription payments are stored and reported separately from hostel resident fee payments. | [STATED] | 4, 6 |
| FR-SUB-13 | Reminders before trial end / period end / grace end. | [PROPOSED] (Q-33) | 9 |
| FR-SUB-14 | Trial-eligibility checks (one trial per tenant, per verified email and phone — default) are evaluated atomically, and their outcome is audited. | [PROPOSED] (Q-37) | 4 |
| FR-SUB-15 | After approval the owner can view a subscription payment receipt (payment confirmation, PKR, not a tax invoice until launch verification). | [PROPOSED] (Q-40) | 4 |
| FR-SUB-16 | EasyPaisa recipient name/number are configurable; owners see a configurable 1–2 business-day review target that is explicitly **not a guaranteed service level**. | [DECIDED] (Q-25) | 4 |

### 3.5 Rooms, residents, bookings
| ID | Requirement | Source | Phase |
|---|---|---|---|
| FR-HST-01 | Rooms and beds with capacity; a bed cannot be double-booked. | [STATED] / [PROPOSED] (constraint) | 5 |
| FR-HST-02 | Residents with profile and one or more guardians. | [STATED] | 5 |
| FR-HST-03 | Bookings with check-in and check-out; "active resident" count is enforced against plan/trial limits. | [STATED] / Q-08 | 5 |
| FR-HST-04 | Student login can be linked to a resident record via invitation. | [PROPOSED] | 5 |

### 3.6 Fees (resident fees — not SaaS billing)
| ID | Requirement | Source | Phase |
|---|---|---|---|
| FR-FEE-01 | Fee structures (configurable components). | [STATED] | 6 |
| FR-FEE-02 | Voucher generation per resident/period with lifecycle in business-rules §9. | [STATED] | 6 |
| FR-FEE-03 | Payments incl. **partial payments**; receipts generated per payment. | [STATED] | 6 |
| FR-FEE-04 | Expenses tracking per branch. | [STATED] | 6 |
| FR-FEE-05 | Voucher PDF generation with authorization checks. | [STATED] | 6 |
| FR-FEE-06 | Payment reversal/correction via append-only entries with reason and audit (no delete). | [PROPOSED] | 6 |
| FR-FEE-07 | While the subscription is `expired`, the Owner and staff holding `fees.collect` can record legitimate payments against existing issued dues, subject to audit logging; new bookings and other ordinary operations remain blocked. A security suspension may be stricter. | [DECIDED] (Q-09b); related limits Q-38 | 6 |

### 3.7 Student portal
| ID | Requirement | Source | Phase |
|---|---|---|---|
| FR-STU-01 | Download own voucher PDFs. | [STATED] | 7 |
| FR-STU-02 | View own balance. | [STATED] | 7 |
| FR-STU-03 | View own receipts. | [STATED] | 7 |
| FR-STU-04 | Submit complaints and see complaint status. | [STATED] | 7 |
| FR-STU-05 | View notices addressed to them. | [STATED] | 7 |
| FR-STU-06 | Submit and track leave requests. | [STATED] | 7 |
| FR-STU-07 | View/edit permitted profile fields. | [STATED] | 7 |

### 3.8 Staff portal
| ID | Requirement | Source | Phase |
|---|---|---|---|
| FR-SPT-01 | Dashboard of assigned operations according to permissions. | [STATED] | 8 |
| FR-SPT-02 | Manage complaints (acknowledge, assign, update, resolve). | [STATED] | 7–8 |
| FR-SPT-03 | Review leave requests. | [STATED] / Q-19 | 7–8 |
| FR-SPT-04 | Visitor log. | [STATED] / Q-19 | 8 |
| FR-SPT-05 | Publish notices. | [STATED] | 7–8 |

### 3.9 Super Admin portal
| ID | Requirement | Source | Phase |
|---|---|---|---|
| FR-SAD-01 | Tenant management. | [STATED] | 4 |
| FR-SAD-02 | Plan and platform-configuration management (versioned, audited). | [STATED] | 4 |
| FR-SAD-03 | Subscription management and manual payment review queue. | [STATED] | 4 |
| FR-SAD-04 | Audit log viewer with filters. | [STATED] | 4 |
| FR-SAD-05 | Platform-staff permission levels ("authorized" Super Admin): `payments.review`, `config.write`, `tenants.suspend`, `hostel.verify`, `audit.read`, `support.access`. | [STATED] / Q-10 | 4 |
| FR-SAD-06 | Super Admin accounts are created only by an out-of-band bootstrap script using environment-supplied secrets; no default credentials and no public Super Admin registration. | [PROPOSED] (A-29) | 2 |

### 3.10 Cross-cutting
| ID | Requirement | Source | Phase |
|---|---|---|---|
| FR-RPT-01 | Reports (scope to be decided — Q-27). | [STATED] | 9 |
| FR-NTF-01 | Notifications (channels to be decided — Q-20). | [STATED] | 9 |
| FR-BAK-01 | Automated backups appropriate to the selected hosting/database services, a documented retention policy, restricted backup access, periodic restore tests, and tenant-authorized data export. Provider capabilities are verified before the production service is chosen. | [DECIDED] (Q-21) / [STATED]; export Q-11 | 9 |
| FR-DOC-01 | Secure document access: every file/PDF download is authorized and tenant-scoped; there is no public access to student documents, payment proofs, vouchers or receipts. Files sit behind a private storage abstraction. | [STATED] / [DECIDED] (Q-22) | 4, 6 |
| FR-DOC-02 | Configurable invoice/receipt templates in PKR; no invented tax rates and no tax-compliance claim. Scope of templates: Q-40. | [DECIDED] (Q-29) | 4, 6, 9 |
| FR-AUD-01 | Audit log for sensitive administrative and financial actions. | [STATED] | 2→ |

## 4. Non-functional requirements

| ID | Requirement | Source |
|---|---|---|
| NFR-SEC-01 | Tenant isolation enforced in every relevant backend operation (see architecture §6). | [STATED] |
| NFR-SEC-02 | Never trust client-supplied `tenantId`, role, price, amount, payment status, or subscription status. | [STATED] |
| NFR-SEC-03 | Secure password hashing, validation, authorization, rate limiting, secure session/token handling, safe error responses. | [STATED] |
| NFR-SEC-04 | No passwords, OTPs, secrets, or sensitive payment data in logs. | [STATED] |
| NFR-SEC-05 | Secrets only via environment variables; commit only `.env.example` with safe placeholders. | [STATED] |
| NFR-DAT-01 | Indexes and DB constraints where appropriate. | [STATED] |
| NFR-DAT-02 | Safe, reversible migrations and data scripts. | [STATED] |
| NFR-TST-01 | Automated unit, integration, and end-to-end tests; no test claimed as passing unless actually run. | [STATED] |
| NFR-TST-02 | Vitest (applicable unit tests), Supertest (API integration), Playwright (end-to-end); compatibility with the chosen framework versions is verified before implementation. | [DECIDED] |
| NFR-API-01 | Versioned REST API under `/api/v1`. | [STATED] |
| NFR-ARC-01 | Modular monolith with enforced module boundaries. | [STATED] |
| NFR-OPS-01 | No deployment, spending, deletion, or production changes without explicit approval. | [STATED] |
| NFR-OPS-02 | Local development first, then staging with automated checks; hosting and CI options are recommended but nothing is purchased or deployed without approval; the production provider is decided before launch. | [DECIDED] (Q-28) |
| NFR-PRV-01 | Minimize personal data; CNIC collection is not mandatory by default; privacy, retention, consent and legal questions go to qualified local review before launch; no legal-compliance claim without verification. | [DECIDED] (Q-24) |
| NFR-QLT-01 | Keep requirements checklist, implementation status, test report, known issues, next steps up to date. | [STATED] |
| NFR-USE-01 | Usable on low-end Android phones and slow connections (primary users in Pakistan). | [PROPOSED] |
| NFR-I18N-01 | English in v1; architecture must not block Urdu/RTL later. | [PROPOSED] (Q-23) |
| NFR-PRF-01 | List endpoints paginated; no unbounded queries. | [PROPOSED] |
| NFR-AVL-01 | Targets for availability/RPO/RTO. | **Undefined** (Q-21) |

## 5. Out of scope (until explicitly approved)
Online payment gateway integration (EasyPaisa API/JazzCash/cards), automated bank reconciliation, native mobile apps, multi-currency, payroll, mess/menu management, inventory/asset tracking, and deployment/hosting setup.

---

## 6. Open questions and ambiguities (**need your decision**)

35 original questions plus 3 sub-questions (Q-04b, Q-09b, Q-25b) plus 5 raised by the 2026-10-17 decisions (Q-36…Q-40) = **43 entries**. Several are now resolved; see the register. Classification and recommended defaults: [decision-register.md](decision-register.md).

These are listed separately from assumptions on purpose. Items marked ⛔ block Phase 1 or the named phase and should be answered first.

| ID | Area | Question | Blocks |
|---|---|---|---|
| Q-01 ⛔ | Domain model | What is the hierarchy: **Tenant → Branch**, or **Tenant → Hostel → Branch**? The brief says "hostel/branch management" and "one branch" for the trial. Is "hostel verification" per tenant or per branch? | Phase 3 |
| Q-02 | Hostel verification | What does it involve (documents? who reviews — Super Admin?) and what, if anything, does it gate? The brief only requires email+phone before payment. | Phase 3 |
| Q-03 ⛔ | Trial end | Does the trial get a grace period? What state does a tenant enter when the trial ends unpaid? | Phase 4 |
| Q-04 ⛔ | Billing periods | Is "monthly" a calendar month or 30 days? "Yearly" 365 days or calendar year? Is there a yearly discount? Do plans differ in limits (residents, branches, staff)? | Phase 4 |
| Q-05 ⛔ | Renewal timing | When payment is approved during `active` or `grace`, does the new period start at the old period end (no lost days) or at approval time? After full expiry? | Phase 4 |
| Q-06 | Plan changes | Mid-term upgrade/downgrade, proration, refunds, and what happens if a downgrade leaves the tenant above the new limits. | Phase 4 |
| Q-07 ⛔ | Verification delivery | Which email and SMS providers? SMS and email services cost money (rule 10: needs your approval). Is WhatsApp OTP acceptable? | Phase 2 |
| Q-08 | "Active resident" | Is it residents with status checked-in only, or also reserved/booked? Is the limit enforced at booking, at check-in, or both? | Phase 5 |
| Q-09 ⛔ | Expiry access | After expiry: can staff log in (read-only?) Can students still view/download vouchers and receipts? (Proposed defaults in A-09.) | Phase 4 |
| Q-10 ⛔ | Super Admin power | Can Super Admin view tenant operational data (residents, fees)? Are there multiple platform-staff levels (e.g., reviewer vs. config admin)? Is two-person approval needed above an amount? | Phase 4 |
| Q-11 | Export/retention | After expiry: export format (CSV/PDF/JSON), scope, and whether there is ever a deletion path (e.g., on owner request after N months). Brief says only "no deletion on expiry". | Phase 9 |
| Q-12 ⛔ | Student identity | Who creates student accounts (owner/staff invitation)? Login identifier (email, phone, CNIC)? Can a student exist in more than one hostel/tenant? | Phase 3/5 |
| Q-13 | Staff permissions | Fixed roles (e.g., Warden, Accountant) or custom permission sets? Per-branch assignment? | Phase 3 |
| Q-14 ⛔ | Resident fee collection | Are resident fee payments recorded **manually by staff only** (cash/bank/EasyPaisa received outside the system), or can students also submit payment proofs or pay online? | Phase 6 |
| Q-15 | Fee structure | Components (rent, mess, security deposit, utilities), cadence, late fees, discounts, voucher numbering format. | Phase 6 |
| Q-16 | Deposits/refunds | How are security deposits and refunds on check-out handled? | Phase 6 |
| Q-17 | Overpayment | Are advance payments / credit balances allowed? | Phase 6 |
| Q-18 | Complaints | Categories, priority, SLA/escalation, attachments, reopen window, auto-close timeout. | Phase 7 |
| Q-19 | Leave/visitors | Who approves leave? Does leave affect fees? Visitor log: pre-approved by students, or walk-in log by staff only? | Phase 7/8 |
| Q-20 | Notifications | Channels (in-app, email, SMS, WhatsApp) and cost approval. | Phase 9 |
| Q-21 | Backups | Who is responsible (Atlas backups vs. app-level)? RPO/RTO, retention, restore drill. Backup features depend on the Atlas cluster tier and plan — **verify current Atlas features and costs at decision time**; nothing is provisioned or purchased by these docs. | Phase 9 |
| Q-22 | File storage | Provider (S3-compatible, Cloudinary, GridFS), size/type limits, malware scanning, retention. | Phase 4/6 |
| Q-23 | Language | English only, or Urdu/RTL in v1? | Phase 1 |
| Q-24 | Compliance | Pakistan data-protection obligations; storing CNIC copies; data residency / Atlas region. | Phase 3 |
| Q-25 ⛔ | EasyPaisa details | Receiving account(s) shown to owners; reference format; maximum age of payment time; what to do on amount mismatch (under/over); target review SLA. | Phase 4 |
| Q-26 | Duplicate references | Must a transaction reference be unique **platform-wide** (proposed) or only per tenant? May a *rejected* reference be resubmitted? | Phase 4 |
| Q-27 | Reports | Which reports and export formats (PDF/CSV/Excel)? | Phase 9 |
| Q-28 | Hosting/CI | Hosting target, environments, CI provider (no deployment without approval). | Phase 1/10 |
| Q-29 | Tax/invoicing | Do SaaS subscription receipts need tax invoice format (sales tax/FBR)? | Phase 4 |
| Q-30 | Account security | Mandatory MFA for Super Admin/Owner? Password reset channel (email only, or phone)? | Phase 2 |
| Q-31 | Multi-owner | Can a tenant have multiple owners/co-owners or a separate billing contact? | Phase 3 |
| Q-32 | Support path | What is the billing/support channel after expiry (in-app support ticket, email, phone)? | Phase 4 |
| Q-33 | Reminders | Reminder schedule before trial/period/grace end. | Phase 9 |
| Q-34 | Trial start | Does the trial start at registration, at email verification, or at first branch creation? | Phase 3 |
| Q-35 | Concurrency | May an owner have more than one pending subscription payment at once (proposed: no — A-24)? | Phase 4 |
| Q-04b | Plan values | What are the actual plan prices, yearly discount (if any), and per-plan limits (residents, branches, staff)? **Never invented here; entered by Super Admin as configuration.** | Pre-launch |
| Q-09b | Expiry & fee recording | While `expired`, may staff/owner still **record resident fee payments** (cash already received)? Blocking protects the "expired = read-only" rule; allowing protects the hostel's own records. | Phase 4/6 |
| Q-25b | Amount mismatch & payment age | Rules when verified amount differs from expected, and the maximum age/future tolerance of the stated payment time. | Phase 4 |
| Q-36 | Trial start: required verification | Which verifications are "required" before the trial starts — email, phone, both, and/or tenant (hostel) verification? What may an owner do while the trial has not started? | Phase 3/4 |
| Q-37 | Trial eligibility checks | Which "trial eligibility checks" must succeed before the trial starts (for example one trial per tenant, per verified email, per verified phone)? What happens when a check fails, and can anyone override it? | Phase 4 |
| Q-38 | Expired-state operations | While a subscription is expired, beyond recording payments against existing dues, which operations stay allowed: reversing a payment recorded during expiry, issuing vouchers, adjustments, voids, check-out, receipt generation? | Phase 4/6 |
| Q-39 | CNIC and resident documents | May CNIC be collected as an optional field only, can an owner make it required, and are CNIC images or other resident documents uploadable in v1? | Phase 5 |
| Q-40 | Invoice/receipt templates | Which documents use configurable invoice/receipt templates (resident vouchers, resident receipts, subscription payment receipts), what is configurable, and who edits each template? | Phase 4/6/9 |

## 7. Assumptions (proposed defaults — **not approved policy**)

41 assumptions: A-01…A-38 plus the split-out remainders A-12b, A-20b and A-21b. A-27…A-37 were added in the v2 reconciliation; A-38 and the three remainders in v3. Rows marked "Approved 2026-10-17" record only the approved scope. Classification: [decision-register.md](decision-register.md).

Each assumption exists only so the docs are internally consistent. Please accept, change, or reject.

| ID | Assumption | Related |
|---|---|---|
| A-01 | **Tenant → Branch** hierarchy; trial allows exactly one branch. | Q-01 |
| A-02 | Money is stored as **integer paisa**; no floating point. (PKR as the only currency was approved 2026-10-17; the integer-paisa storage detail still awaits approval.) | — |
| A-03 | All timestamps stored in UTC; displayed in Asia/Karachi (UTC+5, no DST). | — |
| A-04 | Short-lived access token (~15 min) + rotating refresh token in `HttpOnly; Secure; SameSite` cookie with reuse detection. | NFR-SEC-03 |
| A-05 | Passwords hashed with **argon2id** (bcrypt as fallback if argon2 is unavailable). | NFR-SEC-03 |
| A-06 | Plans and platform settings live in MongoDB (`plans`, `platform_config`), edited by authorized Super Admin, versioned and audited; env vars hold secrets only. | FR-SUB-01 |
| A-07 | Grace period applies to **paid** periods only; unpaid trial end moves directly to `expired` unless you decide otherwise. | Q-03 |
| A-08 | New period start: from `trial_pending`, `trialing` or `expired` → **approval time**; from `active` or `grace` → the **previous period end** (early renewals stack). | Q-05 |
| A-09 | Access after expiry per business-rules §7 (owner: billing/support/read-only/export; staff: read-only; students: read-only own vouchers/receipts/profile; plus recording payments against existing dues, approved via Q-09b). | Q-09 |
| A-10 | Super Admin has **no routine access** to tenant operational data. Support access requires a time-boxed, audited, owner-consented grant. | Q-10 |
| A-11 | Soft-delete only for operational records; no hard deletes through the application. | NFR-OPS-01 |
| A-12 | Standard JSON envelope, centralized error handling, request validation, and consistent pagination. **Approved 2026-10-17.** | api-contracts |
| A-13 | Email/SMS/storage sit behind provider-independent interfaces and the system never claims delivery without a configured provider (approved via Q-07). In development/test only, messages go to an in-memory test outbox (never to logs); in production with no provider the send endpoints return `503 PROVIDER_NOT_CONFIGURED`; the local-disk file adapter is hard-disabled in production. The test-outbox and production-disable details await approval. | Q-07, rule 9 |
| A-14 | Single MongoDB Atlas region (to be chosen by you); backup capabilities and cost depend on the cluster tier — to be verified and approved before any paid tier is used. | Q-21, Q-24 |
| A-15 | A user account belongs to **at most one tenant**; a student belongs to one branch at a time. | Q-12 |
| A-16 | Payment proof uploads: JPG/PNG/PDF, max 5 MB, stored privately, served only via authorized endpoint. | Q-22 |
| A-17 | Voucher and receipt numbers are sequential per branch via atomic counters. | Q-15 |
| A-18 | Transaction references are normalized (trim, case-fold) and unique platform-wide among `pending` and `approved` payments. | Q-26 |
| A-19 | "Active resident" = booking status `checked_in`. | Q-08 |
| A-20 | Monorepo with separate frontend and backend applications and shared types/contracts where appropriate. **Approved 2026-10-17.** | Q-28 |
| A-21 | Vitest for applicable unit tests, Supertest for API integration tests, Playwright for end-to-end tests; compatibility with the chosen framework versions is verified before implementation. **Approved 2026-10-17.** | NFR-TST-01 |
| A-22 | English-only UI in v1, strings externalized to ease Urdu later. | Q-23 |
| A-23 | OTP defaults: 6 digits, 10-minute expiry, 5 attempts, 60-second resend cooldown — all configurable. | FR-AUTH-03 |
| A-24 | One pending subscription payment per tenant at a time. | Q-35 |
| A-25 | OWASP ASVS Level 2 used as the security verification target. | NFR-SEC |
| A-26 | If a payment that was already `pending` is approved while the tenant is `suspended`, the period and dates are recorded but status stays `suspended` until Super Admin lifts it. | business-rules §5 |
| A-27 | Grace days are **snapshotted into each period when it is created** (`graceDaysSnapshot`); later config changes do not alter an existing period's grace end. The trial has no grace (A-07). | Q-05 |
| A-28 | While `suspended`, the owner may view billing but **cannot submit new payments** (contact support instead). | A-26, Q-10 |
| A-29 | Super Admin accounts are created only via an out-of-band bootstrap script with env-supplied secrets; no default credentials; no public registration. | Q-10, Q-30 |
| A-30 | `users.phone` uniqueness is enforced only for `owner` and `super_admin` (OTP identity); not for staff/students (a guardian's or shared phone is common). | Q-12 |
| A-31 | Tenant-side audit-log viewing is **not in v1**; only Super Admin (`audit.read`) views audit logs. | Q-10 |
| A-32 | Draft vouchers are discarded by **soft delete**. An issued voucher can be voided only when its net payments are zero (reverse payments first). | Q-15 |
| A-33 | `fee_payments.kind` and `receipts.kind` are `payment` or `reversal`; a reversal creates a linked credit-note-style receipt. | Q-15 |
| A-34 | Auth abuse defaults (configurable): 5 failed logins per account in 15 minutes triggers temporary lockout with backoff; OTP defaults per A-23. | Q-30 |
| A-35 | Complaint defaults (configurable per tenant): reopen window 7 days; auto-close 7 days after `resolved` without student response; no priority/SLA timers/attachments in v1. | Q-18 |
| A-36 | `paidAt` on a subscription payment must not be in the future (small clock-skew tolerance) and not older than `maxPaymentAgeDays` (config default 30). | Q-25b |
| A-37 | Student account lifecycle: after check-out the student keeps **read-only** access to own vouchers/receipts/balance until the owner archives the resident; archiving disables login. | Q-12 |
| A-12b | Pagination defaults: page size 20, max 100 (cursor for large collections); `Idempotency-Key` header on financial POSTs. | A-12 |
| A-20b | Use npm workspaces with `apps/api`, `apps/web`, and `packages/contracts`. | A-20 |
| A-21b | `mongodb-memory-server` runs as a replica set so transaction tests can run. | A-21 |
| A-38 | The review-target indicator counts business days as Monday–Friday in Asia/Karachi with no holiday calendar in v1; it is display-only and never approves or rejects a payment. | Q-25 |

## 8. Requirements checklist (status snapshot)

| Group | Count | Planned | In progress | Done |
|---|---|---|---|---|
| Functional (FR-*) | 68 | 68 | 0 | 0 |
| Non-functional (NFR-*) | 19 | 19 | 0 | 0 |

No implementation exists; every item is **Planned**. This table is updated at the end of each phase.
