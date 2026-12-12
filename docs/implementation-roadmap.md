# HostelHub — Implementation Roadmap (Phase 0)

| Field | Value |
|---|---|
| Status | **DRAFT v3 — updated with your 2026-10-17 decisions; awaiting final Phase 0 approval. Nothing past Phase 0 is approved or started.** |
| Working rule | One phase at a time. At the end of every phase I stop and wait for your review **[STATED]**. |
| Legend | `Q-*`/`A-*`/`E-*`/`LG-*` → [decision-register.md](decision-register.md) (status of every item and the launch gates). Wording: [requirements.md](requirements.md). |

---

## 1. Phase overview

"Items to approve first" are generated from the decision register: the phase should not start until each is approved (or its recommended default is explicitly adopted). Launch gates (LG-01…LG-08) are **not** phase blockers; they must be cleared before public launch.

| Phase | Name | Main outcome | Items to approve first |
|---|---|---|---|
| **0** | Planning (this phase) | The 8 required documents plus the decision register | — |
| 1 | Foundation | Compatibility memo, then monorepo, tooling, lint/type/test harness, config, error/log/redaction, DB connection | A-20b, A-21b |
| 2 | Identity & verification | Users, login, sessions, email/phone verification through provider-independent interfaces (test outbox, no delivery claims), password reset, audit foundation, Super Admin bootstrap script | Q-30, A-04, A-05, A-13, A-23, A-29, A-34 |
| 3 | Tenancy, onboarding, staff | Owner registration creates the **tenant** (Tenant → Branch), branches, tenant (hostel) verification status, staff invitations and permissions, route-metadata registry, tenant repository plugin, isolation suite v1 | Q-12, Q-13, A-15, A-30 |
| 4 | Subscriptions & Super Admin | Plans/config (no hard-coded prices), `trial_pending` subscription wired into registration, trial start after verification and eligibility checks, derived six-state machine, subscription gate incl. `collect` class, manual EasyPaisa payments with configurable recipient and review target, review queue, grace/expiry, read-only access, support requests, audit viewer | Q-03, Q-04, Q-05, Q-09, Q-10, Q-25b, Q-26, Q-32, Q-35, Q-36, Q-37, A-02, A-03, A-06, A-07, A-08, A-09, A-10, A-16, A-18, A-24, A-26, A-27, A-28, A-36, A-38 |
| 5 | Hostel core | Rooms, beds, residents, guardians, bookings, check-in/out, plan-limit enforcement, student invitations | Q-08, Q-39, A-19, A-37 |
| 6 | Resident fees | Fee structures, vouchers, payments (incl. recording while expired), receipts, expenses, PDFs with fixed default templates | Q-14, Q-15, Q-17, Q-38, A-17, A-32, A-33 |
| 7 | Student portal + services | Student portal, complaints, leave, notices | Q-18, Q-19, A-35 |
| 8 | Staff portal | Staff dashboard, visitors, assigned operations | — |
| 9 | Reports, notifications, backups/exports | Reports, notification channels, owner export, template editing, backup procedure and restore tests, reminders | — |
| 10 | Hardening & release readiness | ASVS L2 review, performance, full E2E, staging with automated checks, launch-gate review; **deployment only with your approval** | — |

Reason for the order: identity, tenancy, and the subscription gate come **before** feature modules so every later module is built behind the gate and inside the tenant plumbing instead of retrofitting them.

## 2. Phase details

### Phase 1 — Foundation
- **Step 0 (precondition, approved):** deliver the **compatibility memo** (exact versions of Node, TypeScript, Vite, React, Vitest, Supertest, Playwright, MongoDB driver/Mongoose, mongodb-memory-server, checked against official sources). Nothing is installed until you approve it; A-20b and A-21b are confirmed there.
- **Scope:** monorepo with separate frontend and backend apps and shared types/contracts; TypeScript; ESLint + import-boundary rules; Prettier; Vitest/Supertest/Playwright scaffolding; env validation + `.env.example`; pino logger with redaction; centralized error handler and consistent JSON envelope; request validation and pagination helpers; request id; helmet/CORS/rate-limit baseline; MongoDB connection + in-memory replica-set test setup; `/healthz`, `/readyz` (with `501` behavior for unshipped routes); CI workflow file may be **written but not enabled**; empty web shell.
- **Not in scope:** any business feature; any hosting, domain, or cloud resource. I may recommend hosting and CI options, using verified current information, but nothing is purchased.
- **Exit criteria:** AC-GEN-02…05, AC-GEN-07…08 executed and passing; lint, typecheck, baseline tests actually run with commands and real output recorded; secret scan and `npm audit` reported honestly.

### Phase 2 — Identity & verification
- **Scope:** `users`, `sessions`, `verification_challenges`; login/refresh/logout; password reset; email and phone verification behind provider-independent interfaces — `deliveryStatus` never claims delivery, dev/test uses an in-memory outbox, production without a provider returns `503`; rate limits and lockout; audit logger; `/me`; **Super Admin bootstrap script** (env-supplied secrets, no default credentials).
- **Exit criteria:** AC-AUTH-01…08, AC-AUTH-10…11, AC-SAD-06, AC-GEN-01; auth-abuse tests; no real SMS/email provider used or paid for; no invented credentials.
- **Risks:** SMS cost/abuse (T-35); MFA scope depends on Q-30.

### Phase 3 — Tenancy, onboarding, staff
- **Scope:** `tenants`, `branches` (Tenant → Branch); owner registration creating the **tenant only** (the subscription and trial arrive in Phase 4); tenant (hostel) verification status; staff invitations; permission keys and assignment to ≥ 1 branch; route-metadata registry enforced at boot; fail-closed tenant repository plugin; isolation suite v1; owner support-access grants.
- **Exit criteria:** AC-TEN-01…03, AC-TEN-06…08, AC-PRM-01…10. The isolation suite covers every route that exists at the end of the phase.

### Phase 4 — Subscriptions, manual payments, Super Admin
- **Scope:** `plans`, `platform_config`, `subscriptions`, `subscription_periods`, `subscription_payments`, `trial_claims`, `support_requests`, `files` (proof upload via the private `FileStore`); effective-state function with the §5.5 date rules and the sixth state `trial_pending`; reversible backfill script creating `trial_pending` subscriptions for tenants created in Phase 3 (development data only); trial start on required verification plus eligibility checks; subscription gate including the `collect` class; owner billing screens with configurable recipient and review-target text; payment submission; Super Admin review, approve/reject, suspend/unsuspend, plan/config editing (no hard-coded prices), tenant-verification review, audit viewer, support requests; subscription payment receipt if Q-40 is approved (fixed default template); read-only expiry access. **No export in this phase** (`501 NOT_IMPLEMENTED`).
- **Exit criteria:** AC-AUTH-09, AC-TRL-01…03, AC-TRL-05…12, AC-SUB-01…14, AC-PAY-01…26, AC-EXP-01…02, AC-EXP-05…08, AC-SAD-01…05, AC-SAD-07…10, AC-FIL-01…05, AC-TEN-05, AC-GEN-09, including the **concurrent double-approval**, **trial-claim race** and **fault-injection rollback** tests. The gate matrix is unit-tested against the route registry (six states × gate classes); every later phase adds its routes to that test.
- **Risks:** highest business risk; the policy items for this phase must be approved first.

### Phase 5 — Hostel core
- **Scope:** rooms, beds, residents, guardians, bookings, check-in/out, active-resident limit, student invitations (`/residents/{id}/invite-portal`, student `accept-invite`). CNIC only as an optional field, per the Q-39 outcome.
- **Exit criteria:** AC-HST-01…04, AC-TRL-04, AC-STU-14…15; isolation suite and gate matrix extended.

### Phase 6 — Resident fees
- **Scope:** fee structures, voucher lifecycle, partial payments, reversals, receipts, expenses, PDFs from fixed default templates, counters; the `collect` class including recording while `expired` (audited with the subscription state).
- **Exit criteria:** AC-FEE-01…13, AC-EXP-09…12, AC-FIL-06; money-invariant property tests; PDF authorization and escaping tests.
- **Risks:** accounting rules beyond the recommended minimum are **not** invented.

### Phase 7 — Student portal and services
- **Scope:** `/student/*`, complaints lifecycle, leave requests, notices, staff-side complaint and leave handling.
- **Exit criteria:** AC-STU-01…13, AC-STU-16…19, AC-CMP-01…06, AC-EXP-04; E2E student journey (AC-STU-10).

### Phase 8 — Staff portal
- **Scope:** staff dashboard (assigned operations only), visitor log.
- **Exit criteria:** new criteria for visitors and the staff dashboard are **written at the start of Phase 8** (none exist yet); re-run isolation suite and gate matrix.

### Phase 9 — Reports, notifications, backups/exports
- **Scope:** reports as decided, notification channels as approved, reminders job, owner data export, template editing, backup procedure with documented retention policy, restricted access and a periodic restore test.
- **Exit criteria:** AC-EXP-03, AC-TEN-04; report-isolation, export-authorization, reminder-idempotency, template and restore-test criteria (to be written at phase start).

### Phase 10 — Hardening and release readiness
- **Scope:** ASVS L2 review, dependency and secret audits, load/limit tests, full E2E, staging with automated checks, observability, runbooks, launch-gate review (LG-01…LG-08).
- **Exit criteria:** AC-GEN-06; full regression of every earlier criterion; all criteria passed or listed in Known Issues. **Deployment, production DB changes, and spending only with explicit approval.**

## 3. Criterion-to-phase map (all 160 acceptance criteria)

Every criterion appears exactly once, in the phase where it is first implemented and executed. Later phases re-run earlier suites as regression.

| Phase | Criteria first executed |
|---|---|
| 1 | AC-GEN-02…05, AC-GEN-07…08 |
| 2 | AC-AUTH-01…08, AC-AUTH-10…11, AC-SAD-06, AC-GEN-01 |
| 3 | AC-TEN-01…03, AC-TEN-06…08, AC-PRM-01…10 |
| 4 | AC-AUTH-09, AC-TRL-01…03, AC-TRL-05…12, AC-SUB-01…14, AC-PAY-01…26, AC-EXP-01…02, AC-EXP-05…08, AC-SAD-01…05, AC-SAD-07…10, AC-FIL-01…05, AC-TEN-05, AC-GEN-09 |
| 5 | AC-HST-01…04, AC-TRL-04, AC-STU-14…15 |
| 6 | AC-FEE-01…13, AC-EXP-09…12, AC-FIL-06 |
| 7 | AC-STU-01…13, AC-STU-16…19, AC-CMP-01…06, AC-EXP-04 |
| 8 | — (new criteria written at phase start) |
| 9 | AC-EXP-03, AC-TEN-04 |
| 10 | AC-GEN-06 |

Totals: 160 criteria mapped; 0 executed.

## 4. Requirements checklist (summary)

| Group | Total | Planned | In progress | Done |
|---|---|---|---|---|
| FR-* | 68 | 68 | 0 | 0 |
| NFR-* | 19 | 19 | 0 | 0 |

Per-ID detail: [requirements.md](requirements.md) §3–4.

## 5. Implementation status

| Phase | Status |
|---|---|
| 0 Planning | **Documents updated (v3) — awaiting your final approval** |
| 1–10 | Not started (not approved) |

No application code exists.

## 6. Test report (Phase 0)

**Planned vs executed**

| Measure | Count |
|---|---|
| Acceptance criteria planned | 160 |
| Implemented as tests | 0 |
| Executed | 0 |
| Passed | 0 |
| Failed | 0 |

No test, lint, build, or security-scan result is claimed. No test code exists.

**Commands actually run (documentation work only)**
- Session 1 (initial documents): `pwd`; `ls -la /home/claude`; `git -C /home/claude rev-parse --is-inside-work-tree` (→ not a git repository); `ls -la` of the uploads and outputs folders (both empty); `node -v` (v22.22.2); `npm -v` (10.9.7); `mkdir -p /mnt/user-data/outputs/docs`; `grep -c`/`wc -l`/`ls` count and link checks.
- Session 2 (reconciliation): `find /` for the eight document names; `git rev-parse` on the outputs folder; `grep`/`wc` review scans; Python scripts applying exact-match text edits and generating the register and roadmap; Python assertions that the register covers every `Q-*`/`A-*` and that every criterion maps to exactly one phase.
- Session 3 (your 2026-10-17 decisions): `find /` for any `.git`, `package.json`, `pnpm-workspace.yaml`, `turbo.json` outside system and `node_modules` paths (**none found**); `ls` of `/`, `/home`, `/opt`, `/tmp`, uploads and outputs; `git -C /mnt/user-data/outputs/docs rev-parse --show-toplevel` (not a git repository); `git --version` (2.43.0), `python3 --version` (3.12.3), `which zip sha256sum rsync` (zip and sha256sum present; **rsync absent**); Python edit scripts; the same coverage and mapping assertions.
- The Python assertions check **document consistency only**; they are not application tests. The sandbox has no outbound network, so **no framework-version compatibility check has been performed**.

## 7. Known issues / incomplete items

1. 43 question entries and 41 assumptions are classified. **16 items are resolved by your decisions**; **32 questions and 37 assumptions remain open** (recommended defaults or deferred). None is silently approved.
2. **No repository has been identified.** The workspace contains no git repository or Node project; see §8.
3. Eight launch gates (LG-01…LG-08) are deliberately undecided: pricing, tax/invoice fields, legal/privacy review, real EasyPaisa details, email/SMS provider, storage provider, backup retention/RPO/RTO, production hosting/CI.
4. No framework-version compatibility check has been done (required before Phase 1 implementation; needs live sources).
5. Threat likelihood/impact ratings are initial estimates, not measured.
6. Staff permission-preset contents and complaint categories are illustrative until Q-13 and Q-18 are approved.
7. Phases 8 and 9 have no acceptance criteria for visitors, reports, notifications, templates and restore tests yet.

## 8. Repository placement plan (proposed — nothing has been run)

**Findings.** No git repository, `package.json` or workspace file exists anywhere readable in this environment, and the uploads folder is empty. The planning documents exist only in `/mnt/user-data/outputs/docs/` (and the zip described below). Earlier HostelHub material exists outside this environment (a front-end prototype and earlier backend planning with a different scope, e.g. extra roles and offline/real-time features), so the target repository may already contain files. **I have not assumed any repository.**

**Please confirm one of:**

| Option | When to choose | Overwrite risk |
|---|---|---|
| **A. New dedicated empty repository `hostelhub`** (recommended) | You want a clean start matching the approved monorepo | None |
| B. An existing HostelHub repository you name | You already created it | Possible; follow the procedure below |
| C. A course-project repository | Not recommended: different scope | High |

**Safe procedure** (commands for you to run locally; I run nothing against your repository). `REPO` is your repository path; `DOCS` is the unzipped `docs/` folder from `hostelhub-phase0-docs.zip`:

1. Identify and protect: `git -C "$REPO" remote -v`, `git -C "$REPO" status --short`, `git -C "$REPO" log --oneline -n 5`. Stop if the tree is not clean.
2. Branch, never main: `git -C "$REPO" switch -c docs/phase-0-planning`.
3. Verify the download: from the unzipped folder run `sha256sum -c MANIFEST.sha256` (every line must say OK).
4. Conflict check **before copying**: `for f in "$DOCS"/*.md; do b=$(basename "$f"); [ -e "$REPO/docs/$b" ] && echo "EXISTS: $b"; done`. If anything prints, copy into `$REPO/docs/phase-0/` instead (or compare with `diff`) — do not overwrite.
5. Copy without overwriting: `mkdir -p "$REPO/docs" && cp -n "$DOCS"/*.md "$REPO/docs/"`, then `diff -rq "$DOCS" "$REPO/docs"` to confirm.
6. Review and commit on the branch: `git -C "$REPO" diff --stat`, `git -C "$REPO" add docs && git -C "$REPO" commit -m "docs: Phase 0 planning documents (v3)"`, then open a pull request for your review.
7. Roll back if needed: before merging, `git -C "$REPO" switch main && git -C "$REPO" branch -D docs/phase-0-planning`; after merging, `git revert`.

`rsync` is not installed here; the steps above avoid it. Phase 1 will add `.gitignore` (excluding `.env`) before any code, and will not touch existing files without your approval.

## 9. Final Phase 0 approval checklist

Tick each item when you are satisfied:

- [ ] I reviewed the eight documents and the decision register (`docs/decision-register.md`).
- [ ] Roles preserved: Super Admin, Hostel Owner, Warden/Staff, Student.
- [ ] Core rules preserved: 14-day limited trial **starting after verification and eligibility checks**, monthly/yearly plans, verified email and phone before paying, manual EasyPaisa review, student vouchers/receipts, complaints and tracking.
- [ ] I reviewed the six-state machine, including `trial_pending`, and the expired-state rule that allows recording payments against existing dues.
- [ ] I decided or approved the Phase 1 items: A-20b, A-21b.
- [ ] I approved or amended the recommended defaults I want applied (register §12 lists each with exact text); anything unmentioned stays *proposed*.
- [ ] I understand the eight launch gates are undecided and not approved by silence.
- [ ] I confirmed the target repository (§8, option A/B/C) or will do so before documents are copied.
- [ ] I understand no code or test exists, no test has been run, and nothing is deployed, purchased or provisioned.
- [ ] I will reply "Approve Phase 0 — begin Phase 1" (or list changes).

## 10. Next-step instructions
1. Review the documents; start with the decision register (§3 approved decisions, §12 remaining items).
2. Reply with approvals/changes (a short list is enough; see register §13) and the repository choice (§8).
3. Say explicitly: **"Approve Phase 0 — begin Phase 1."**
4. I will then deliver the Phase 1 compatibility memo and explain Phase 1's exact file changes and risks **before** editing anything, work in small reviewable steps, report real test output, and stop at the end of Phase 1.
