# HostelHub — Architecture (Phase 0)

| Field | Value |
|---|---|
| Status | **DRAFT v3 — updated with your 2026-10-17 decisions; awaiting final approval. Nothing described here is built.** |
| Legend | **[STATED]** from the brief · **[PROPOSED]** my proposal · `A-*`/`Q-*` see [requirements.md](requirements.md); approval status in [decision-register.md](decision-register.md) |

---

## 1. Context

```mermaid
flowchart LR
  SA[Super Admin] --> WEB
  OW[Owner] --> WEB
  ST[Staff / Warden] --> WEB
  SU[Student] --> WEB
  WEB[React + Vite SPA] -->|HTTPS JSON /api/v1| API[Node.js + Express modular monolith]
  API --> DB[(MongoDB Atlas)]
  API --> FS[(Private file storage)]
  API -.provider interface.-> MAIL[Email provider]
  API -.provider interface.-> SMS[SMS provider]
  OW -. pays outside system .-> EP[EasyPaisa]
```

- EasyPaisa is **outside** the system boundary. HostelHub never receives money or credentials; it only records a reference that a human verifies **[STATED]**.
- Email/SMS/storage providers are not chosen yet (Q-07, Q-22). They sit behind interfaces **[PROPOSED]**.

## 2. Technology **[STATED]** and supporting choices **[PROPOSED]**

| Layer | Stated | Proposed supporting choices (need approval) |
|---|---|---|
| Frontend | React + Vite | TypeScript, React Router, TanStack Query, React Hook Form + zod |
| Backend | Node.js + Express | TypeScript, zod validation, pino logging (with redaction), helmet, express-rate-limit |
| Database | MongoDB Atlas + Mongoose | Replica-set transactions for money/period operations |
| API | Versioned REST `/api/v1` | OpenAPI generated from zod schemas |
| Testing | Unit, integration, e2e | **Approved:** Vitest (applicable unit tests), Supertest (API integration), Playwright (e2e). **Proposed (A-21b):** mongodb-memory-server as a replica set. Framework-version compatibility is verified before implementation |
| Auth | — | argon2id, short-lived access JWT + rotating refresh cookie (A-04, A-05) |
| Migrations | Safe, reversible | `migrate-mongo` with `up`/`down` and dry-run |

**TypeScript is approved** for both frontend and backend **[DECIDED, E-01]**. Before any dependency is installed, Phase 1 starts with a short compatibility memo listing exact versions (Node, TypeScript, Vite, React, Vitest, Playwright, the MongoDB driver/Mongoose, mongodb-memory-server) checked against official sources at that time **[DECIDED]**.

## 3. Repository layout **[monorepo with separate frontend/backend apps and shared types/contracts DECIDED (A-20); npm workspaces and folder names proposed (A-20b)]**

```
hostelhub/
├─ apps/
│  ├─ api/                    # Express modular monolith
│  │  └─ src/
│  │     ├─ app.ts            # Express composition (no listen)
│  │     ├─ server.ts         # process bootstrap
│  │     ├─ config/           # env parsing (zod), no secrets in code
│  │     ├─ platform/         # cross-cutting: http, auth, tenancy, gate, audit,
│  │     │                    #   errors, logging, db, jobs, storage, notify
│  │     └─ modules/
│  │        ├─ identity/      ├─ tenants/      ├─ staff/
│  │        ├─ subscriptions/ ├─ hostel/       ├─ fees/
│  │        ├─ complaints/    ├─ leave-visitors/ ├─ notices/
│  │        ├─ student-portal/├─ reports/      └─ admin/
│  └─ web/                    # React + Vite SPA (role-based areas)
├─ packages/
│  └─ contracts/              # zod schemas + types shared by api/web
├─ docs/                      # these documents
├─ scripts/                   # reversible data scripts
├─ .env.example               # placeholders only
└─ package.json               # npm workspaces
```

Module boundary rules **[PROPOSED, NFR-ARC-01]**
- Each module exposes a small `index.ts` public interface; other modules import **only** from it (enforced by an ESLint import-boundary rule).
- A module owns its Mongoose models. No module reads another module's collection directly; it calls the owner's service.
- Cross-module side effects (e.g., "payment approved → send notification") go through in-process domain events with explicit handlers, so modules can be extracted later if ever needed.

## 4. Backend modules

| Module | Responsibility | Key collections |
|---|---|---|
| `identity` | Users, login, sessions, password reset, email/phone verification | `users`, `sessions`, `verification_challenges` |
| `tenants` | Tenant, branches, onboarding, hostel verification | `tenants`, `branches` |
| `staff` | Invitations, staff profiles, permissions | `invitations`, `staff_members` |
| `subscriptions` | Plans, config, subscription state, manual payments, review, gate | `plans`, `platform_config`, `subscriptions`, `subscription_periods`, `subscription_payments` |
| `hostel` | Rooms, beds, residents, guardians, bookings | `rooms`, `beds`, `residents`, `guardians`, `bookings` |
| `fees` | Fee structures, vouchers, payments, receipts, expenses, PDFs | `fee_structures`, `vouchers`, `fee_payments`, `receipts`, `expenses`, `counters` |
| `complaints` | Complaint lifecycle | `complaints` |
| `leave-visitors` | Leave and visitor log | `leave_requests`, `visitors` |
| `notices` | Notices and audiences | `notices` |
| `student-portal` | Read-model facade over own records (no own data) | — |
| `reports` | Tenant reports | — (aggregations) |
| `admin` | Super Admin endpoints (tenants, review queue, audit, support requests) | `support_access_grants`, `support_requests`, `audit_logs` |
| `platform/*` | Audit, files, notifications, jobs, errors | `audit_logs`, `files`, `notifications`, `job_runs` |

`student-portal` deliberately has **no schema of its own**; it calls other modules' services with the resident id taken from the session. This keeps one authorization implementation per resource.

## 5. Request pipeline

Middleware order for every `/api/v1` request **[PROPOSED]**:

1. Request id + structured logging (with redaction)
2. Security headers (helmet), CORS (explicit origins only), body size limit
3. Rate limiting (global + stricter on auth, OTP, payment submission)
4. Authentication → `req.principal { userId, role, tenantId, branchIds, permissions }`; additionally `residentId` for students (resolved server-side from `residents.userId`) and `platformPermissions` for Super Admin
5. Validation (zod) of params/query/body — **unknown fields stripped**, so clients cannot send `tenantId`, `status`, `amount`, `role`
6. **Tenant context** attached to async-local storage (§6)
7. **Subscription gate** (§7) using route metadata
8. Authorization: role → permission → resource ownership
9. Handler → service → repository
10. Audit log write (for sensitive routes), inside the same transaction where money/periods change
11. Central error handler: safe error shape, no stack traces or internals to clients

Each route declares metadata, e.g. `{ roles: ['owner'], permission: 'fees.collect', gate: 'write', audit: 'fee.payment.record' }`. A startup check **fails the boot** if any route lacks metadata, so a forgotten check cannot ship **[PROPOSED]**.

## 6. Tenant isolation design

- **Source of truth:** `tenantId` comes from the authenticated principal. Super Admin has `tenantId = null` and uses separate `/admin` routes.
- **Repository layer:** all tenant data access goes through repositories built with `forTenant(ctx)`. A Mongoose plugin on tenant-owned schemas:
  - injects `tenantId` into every `find/update/delete/aggregate` (aggregate gets a leading `$match`),
  - injects `tenantId` on create,
  - **throws** if no tenant context exists (fail closed).
- **IDs:** lookups use `{ _id, tenantId }`; foreign ids return 404.
- **Indexes:** every tenant-owned collection's indexes start with `tenantId`, which also gives performance isolation.
- **Files:** object keys are `tenants/{tenantId}/...`; downloads are streamed through an authorized endpoint.
- **Tests:** an isolation suite iterates the route registry and calls each tenant route as tenant B against tenant A's resource ids (BR-TEN-08).
- **Student scope:** a student principal's `residentId` is resolved server-side; `/student/*` handlers filter by `{tenantId, residentId}` only, and every staff/owner/admin route is closed to the `student` role by metadata (business-rules §13.2).
- **Escape hatch:** unscoped queries are possible only in `platform/` code behind an explicit, grep-able `unscoped()` helper that requires a reason string and is reviewed in every PR.

## 7. Subscription gate

- A single function `effectiveSubscriptionState(subscription, now, config)` returns `trial_pending | trialing | active | grace | expired | suspended`.
- Route metadata declares a class: `public | billing | billing_write | read | write | collect | export`. `collect` is the narrow class for recording resident fee payments against existing dues; it stays allowed while `expired` and is blocked while `suspended` and `trial_pending` **[DECIDED, Q-09b]**. `billing` = view history, withdraw a pending payment, support requests; `billing_write` = submit a **new** subscription payment (blocked while `suspended`, A-28).
- The gate maps (state × class × role) → allow/deny per the matrix in [business-rules §7](business-rules.md). Denials return `402`/`403` with code `SUBSCRIPTION_RESTRICTED` and a billing link.
- The gate never mutates state. State persistence and reminders run in an idempotent job (§10).
- Plan/trial **limits** (branches, active residents) are checked in the owning service at write time, inside the same transaction as the write where feasible, to prevent race-induced overruns.

## 8. Authentication and sessions **[PROPOSED]**

- Login: email + password (argon2id). Generic error messages; constant-time-ish comparison; progressive lockout/backoff per account+IP.
- Access token: short-lived JWT held in memory by the SPA (never `localStorage`). Refresh token: opaque random value, stored **hashed** in `sessions`, delivered via `HttpOnly; Secure; SameSite=Lax/Strict` cookie, rotated on each use; reuse of an old token revokes the session family.
- CSRF: refresh/logout endpoints require a custom header and strict `Origin` check.
- Role and tenant are re-read from the database for sensitive operations (not only from token claims), so role changes and deactivation take effect promptly.
- Password reset and verification tokens: random, single-use, hashed at rest, expiring.
- Super Admin/Owner MFA: recommended default awaiting approval — TOTP **required** for Super Admin, optional for Owner (Q-30).

## 9. Data layer

- Mongoose with strict schemas, `strict: 'throw'`-style behavior on unknown fields for write paths, and `timestamps`.
- **Transactions** (replica set required, available on Atlas) for: payment approval + period creation, fee payment + voucher balance update, counters + document creation, limit-checked creation.
- **Unique/partial indexes** as the last line of defense (duplicate approval/extension, double-booked bed, unique voucher numbers). See [data-model.md](data-model.md).
- Money fields are integer paisa; schema validators reject non-integers.
- Soft delete via `deletedAt`; default query helpers exclude deleted.
- Migrations: `up`/`down` pairs, dry-run mode, run manually against any non-local DB only with your approval **[STATED rule 10]**.

## 10. Background jobs **[PROPOSED]**
- A small in-process scheduler (e.g., `node-cron`) for: persisting subscription transitions + audit, reminders, expiring invitations/OTPs, auto-closing resolved complaints.
- Jobs are **idempotent** and use a lock document in `job_runs` so multiple API instances don't double-run them.
- Correctness never depends on jobs (the gate computes state from dates).

## 11. Files and PDFs
- Storage behind a `FileStore` interface (Q-22). Local-disk adapter for development only.
- Upload checks: size limit, extension + magic-byte sniffing, generated server-side filenames, private ACL, optional malware scan (Q-22).
- Voucher/receipt PDFs: generated server-side from stored snapshots using a library that does **not** execute arbitrary remote content (no headless browser fetching user-supplied URLs), with all user text escaped. Served with `Content-Disposition` and `Cache-Control: private, no-store`.
- Every file endpoint runs the full authorization chain (§5) plus resource ownership.

## 12. Notifications **[PROPOSED]**
- `Notifier` interface with in-app notifications first; email/SMS go through **provider-independent interfaces** **[DECIDED, Q-07]**. An adapter reports only what the provider returned: `accepted_by_provider` (never "delivered" in v1), `not_configured`, or — in development/test only — `simulated_test_only` via an in-memory outbox that tests can read. Codes and message bodies are never logged. No provider credentials exist in the repository.
- Notifications carry no secrets; templates reviewed for data leakage.

## 13. Audit logging
- `platform/audit` exposes `audit.record(ctx, event)`; inside a transaction it uses the same session.
- Append-only collection; restricted DB privileges where possible; redaction list for sensitive keys.

## 14. Configuration and secrets
- Env parsed and validated at boot with zod; missing/invalid values fail startup.
- `.env.example` lists variable names with safe placeholders only. Real `.env` is git-ignored. No secrets in code, tests, fixtures, logs, or docs **[STATED]**.
- Business config (plans, trial, grace, payment instructions) lives in MongoDB, not env (A-06).
- **Super Admin bootstrap (A-29):** Super Admin accounts are created only by a command-line bootstrap script reading secrets from the environment. There are **no default credentials**, no seeded admin in migrations, and no API to create or elevate a Super Admin.

## 15. Observability and logging
- Structured JSON logs with request id; redaction paths for `password`, `token`, `otp`, `authorization`, `cookie`, `reference` (payment) **[PROPOSED]** and payment-proof content.
- Health endpoints `/healthz` (liveness) and `/readyz` (DB reachable) — no sensitive info.
- Error tracking/metrics provider: undecided (cost).

## 16. Frontend architecture **[PROPOSED]**
- One SPA, four role areas: `/admin/*`, `/owner/*`, `/staff/*`, `/student/*`, lazy-loaded per role to keep bundles small (NFR-USE-01).
- Route guards and hidden menu items are **UX only**; the backend is the authority.
- Subscription banners driven by the API's effective state.
- Server state via TanStack Query; forms validated with the same zod contracts as the API.
- Accessibility baseline and responsive design with low-end phones in mind; English strings externalized (A-22).
- Never store tokens in `localStorage`; sanitize rendered user content; no `dangerouslySetInnerHTML` with user data.

## 17. Testing strategy **[STATED need, PROPOSED tools]**

| Level | Scope | Tools | Examples |
|---|---|---|---|
| Unit | Pure logic: state machine, date math, money, permission evaluation, validators | Vitest | grace boundary at exactly `currentPeriodEnd + 3d` |
| Integration | API + real MongoDB (in-memory replica set) | Supertest | duplicate approval race → exactly one extension |
| Isolation suite | Every tenant route vs. foreign tenant | Supertest, generated from route registry | cross-tenant voucher id → 404 |
| Security | Authz matrix, rate limits, upload abuse, injection payloads | Vitest/Supertest | mass-assignment of `status` ignored |
| E2E | Critical flows in a browser | Playwright | owner submits payment → admin approves → access active |
| Static | Lint, type check, dependency audit, secret scan | ESLint, tsc, `npm audit`, gitleaks | CI gate |

Reporting rule **[STATED]**: each phase's test report lists the **exact commands run and their real output summary**. A test is never reported as passing unless it ran and passed; failures and skipped tests are listed.

## 18. Environments
- **[DECIDED, Q-28]** `local` (developer machine, in-memory/Docker Mongo) first; then `staging` with automated checks; `production` only after you approve a provider before launch. A `test` profile runs the automated suites. I will recommend hosting and CI options when we get there, verified against current provider information, but nothing is purchased or deployed without your explicit approval.
- No deployment, paid service, or production change without your explicit approval **[STATED]**. Staging and production are not created without your approval; the production provider is launch gate LG-08.

## 19. Architecture Decision Records (to be accepted by you)

| ADR | Decision | Status |
|---|---|---|
| ADR-001 | Modular monolith with enforced module boundaries | Proposed (aligned with brief) |
| ADR-002 | TypeScript across api/web/contracts | **Approved 2026-10-17** |
| ADR-013 | Provider-independent messaging; never claim delivery without a configured provider; test outbox, no code logging (Q-07) | Approved in principle; adapter details proposed |
| ADR-014 | Subscription gate class `collect` (fee recording allowed while expired) (Q-09b) | Approved |
| ADR-015 | Sixth state `trial_pending`; trial starts after required verification and eligibility checks (Q-34) | Approved in principle; details Q-36/Q-37 proposed |
| ADR-003 | `tenantId` from principal only; fail-closed repository plugin | Proposed |
| ADR-004 | Subscription state derived from dates, persisted by idempotent job | Proposed |
| ADR-005 | Money as integer paisa | Proposed |
| ADR-006 | Access JWT in memory + rotating refresh cookie | Proposed |
| ADR-007 | Replica-set transactions for financial operations | Proposed |
| ADR-008 | Provider interfaces; dev adapters disabled in production | Proposed |
| ADR-009 | Config (plans, trial, grace, instructions) in DB with audit | Proposed |
| ADR-010 | Route metadata registry enforced at boot | Proposed |
| ADR-011 | Super Admin accounts via out-of-band bootstrap only (A-29) | Proposed |
| ADR-012 | Period date math in Asia/Karachi with exclusive ends; grace snapshotted per period (business-rules §5.5, A-27) | Proposed |

## 20. Risks to the architecture

| Risk | Impact | Mitigation |
|---|---|---|
| Forgotten tenant filter in a new query | Cross-tenant leak | Fail-closed plugin, `unscoped()` review, isolation suite |
| Race on payment approval | Double extension | Conditional update + unique index + transaction + test |
| Time-based logic depending on cron | Wrong access | Derived state in the gate |
| Provider costs (SMS/email/storage/Atlas backups) | Spend without approval | Interfaces now; paid choices deferred to you |
| Scope growth beyond one-phase-at-a-time | Uncontrolled change | Roadmap exit criteria + review gates |

## 21. File storage, privacy, backup, and deployment assumptions **[PROPOSED — nothing is provisioned]**

| Topic | Assumption | Decision needed |
|---|---|---|
| File storage | **[DECIDED, Q-22]** private `FileStore` abstraction; no public access to student documents, payment proofs, vouchers or receipts; local-disk adapter for development/test only and **refuses to run in production**; tenant-prefixed keys, authorized streaming (BR-FIL-01) | Provider: launch gate LG-06 |
| Privacy | **[DECIDED, Q-24]** PII minimized; CNIC not mandatory by default (optional, required or images: Q-39); no public URLs; logs redacted (BR-FIL-07) | Qualified local review: LG-03 |
| Backups | **[DECIDED, Q-21]** automated backups appropriate to the chosen hosting/database services, a documented retention policy, restricted backup access, periodic restore tests; provider capabilities verified before the production service is chosen | Retention/RPO/RTO values: LG-07 |
| Deployment | **None.** Local first, then staging with automated checks **[DECIDED, Q-28]**. No hosting, domains, CI runners, or cloud resources are created; a CI workflow file may be written in Phase 1 but is not enabled without approval | Production provider: LG-08 |
| Providers | **[DECIDED, Q-07]** email/SMS behind provider-independent interfaces; no invented credentials; selection deferred to deployment planning | Provider choice: LG-05 |
| Compliance | These are technical controls, **not** a legal compliance statement **[DECIDED, Q-24/Q-29]** | Qualified local review: LG-02, LG-03 |

