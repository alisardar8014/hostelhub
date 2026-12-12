# HostelHub — Security Threat Model (Phase 0)

| Field | Value |
|---|---|
| Status | **DRAFT v3 — design-time analysis only; updated with your 2026-10-17 decisions. No code has been written or tested.** |
| Method | Asset/actor inventory → trust boundaries → STRIDE + abuse cases → mitigations → test hooks |
| Target | OWASP ASVS Level 2 as a verification baseline **[PROPOSED, A-25]** |
| Scope note | Technical risk analysis only. It is **not** a legal/compliance assessment and makes no compliance guarantee. Status v3: reconciled with the other Phase 0 documents and your decisions; **no control has been implemented or tested yet**. |
| Legend | **[STATED]** requirement from the brief · **[PROPOSED]** my mitigation |

## 1. Assets (what we protect)

| ID | Asset | Why it matters |
|---|---|---|
| AS-1 | Tenant operational data (residents, guardians, CNIC if stored, bookings) | PII; cross-tenant leak is the worst-case incident |
| AS-2 | Resident financial records (vouchers, payments, receipts, expenses) | Integrity and confidentiality |
| AS-3 | Subscription state, payment records, and approval decisions | Revenue integrity; free paid access if tampered |
| AS-4 | Credentials, sessions, refresh tokens, OTPs | Account takeover |
| AS-5 | Payment proof files, voucher/receipt PDFs | Sensitive documents |
| AS-6 | Platform configuration (plans, prices, payment instructions) | Redirecting owners' payments to an attacker account |
| AS-7 | Audit logs | Accountability / evidence |
| AS-8 | Secrets (DB URI, JWT keys, provider keys) | Full compromise |
| AS-9 | Backups and exports | Bulk data exposure |

## 2. Actors

| Actor | Trust |
|---|---|
| Anonymous internet user | Untrusted |
| Student | Authenticated, low trust, own-data only |
| Staff | Authenticated, permission-limited |
| Owner | Authenticated, tenant-scoped; may be malicious toward other tenants or the platform (e.g., fake payments) |
| Super Admin | High trust but a **single point of abuse/compromise**; insider risk |
| Other tenant | Adversary for isolation purposes |
| Compromised dependency/provider | Supply-chain risk |

## 3. Trust boundaries
1. Browser ⇄ API (all input untrusted, including role/tenant claims in bodies).
2. API ⇄ MongoDB (API is the only writer; DB user least-privileged).
3. API ⇄ file storage (private; no public URLs).
4. API ⇄ email/SMS providers (outbound; secrets and content leakage risk).
5. Tenant ⇄ tenant (logical boundary inside one database).
6. Tenant roles ⇄ platform admin plane (`/admin` separated).
7. Owner ⇄ EasyPaisa (**outside** the system; we never see credentials) **[STATED]**.

## 4. Threats and mitigations

Likelihood (L) / Impact (I): H, M, L — initial estimates for prioritization, to be reviewed.

### 4.1 Tenant isolation and access control
| ID | Threat | L/I | Mitigation | Test hook |
|---|---|---|---|---|
| T-01 | **Cross-tenant IDOR**: tenant B reads/updates tenant A's resident/voucher by id | H/H | Fail-closed tenant repository plugin; `{_id, tenantId}` lookups; 404 on foreign ids; tenant-leading indexes | Isolation suite across all routes (BR-TEN-08) |
| T-02 | Client sends `tenantId`/`role`/`status` (mass assignment) | H/H | zod strict stripping; server derives from principal | Mass-assignment test per write endpoint |
| T-03 | Missing permission check on a new route | M/H | Route metadata registry; boot fails if absent; authz matrix tests | Generated matrix test (role × route) |
| T-04 | Staff acts outside assigned branch | M/M | Branch filter derived server-side | Staff branch-scope tests |
| T-05 | Student reads another student's voucher/receipt/complaint | H/H | Resident id from session only; ownership check on every read and PDF | Student horizontal-escalation tests |
| T-06 | Privilege escalation: staff grants self permissions or Owner role | M/H | Only Owner may edit permissions; role immutable via API; audited | Negative tests |
| T-07 | Aggregation/report forgets `$match` on tenant | M/H | Report helpers prepend tenant `$match`; review checklist | Report isolation tests |
| T-08 | Stale permissions after role change/deactivation | M/M | Re-read role/permissions for sensitive ops; token versioning; session revoke | Deactivate-then-use test |

### 4.2 Subscription and payment integrity (highest business risk)
| ID | Threat | L/I | Mitigation | Test hook |
|---|---|---|---|---|
| T-10 | Owner obtains paid access without approval (pending treated as paid, forged status) | M/H | State derived only from `subscription_periods`/dates; no client-writable status; pending ignored by gate **[STATED]** | Pending-payment-grants-nothing test |
| T-11 | **Race: double approval** → double extension | M/H | Conditional update `pending→approved`; unique `sourcePaymentId`; single DB transaction **[STATED]** | Concurrent-approve test (N parallel) → exactly 1 period |
| T-12 | Reused/duplicate transaction reference across owners/tenants | H/M | Normalized reference partial-unique index (A-18) | Duplicate submit tests, case/space variants |
| T-13 | Owner manipulates price/amount/plan in request | M/H | Server computes expected amount from plan snapshot; reviewer enters verified amount | Tampered-amount test |
| T-14 | Fake proof / forged screenshot | H/M | Human review is the control; reviewer sees expected vs claimed; audit; (future) bank statement reconciliation | Process control (not automatable) |
| T-15 | Unauthorized Super Admin approves; compromised admin account | L/H | Distinct `payments.review` permission; MFA (Q-30); audit; optional two-person approval above threshold (Q-10); alerting on approvals | Permission negative tests |
| T-16 | Admin changes payment instructions to attacker's account (**fraud**) | L/H | `config.write` separate from `payments.review`; before/after audit; audit is the guaranteed control; an optional notice to other admins depends on the notification decision (Q-20); displayed with "last updated" | Config audit test |
| T-17 | Owner submits stolen/other-person payment, chargeback-style dispute | M/M | Manual verification against actual receipt; reason stored | Process control |
| T-18 | Verification bypass (email/phone) to submit payments **or to start a trial** | M/M | Server-side gate on both; no verification without a configured provider in production (`503`); dev/test uses an in-memory outbox only; OTP hashing, expiry, attempt limits (A-13, A-23) | Unverified-user submission and trial-start tests |
| T-19 | Collecting PIN/OTP/password in free-text fields or proof images | M/H | UI warnings **[STATED]**; no fields for secrets; logging redaction; reviewer guidance to reject proofs showing secrets | Log scan test; UI review |
| T-20 | Plan limit race (two requests exceed trial limit) | M/L | Limit checks within transaction/atomic count guard | Concurrency test on branch/resident limits |
| T-21 | Clock/timezone errors cause early/late expiry | M/M | UTC storage; single derived-state function; date math per business-rules §5.5 with test vectors V1–V8 | Boundary unit tests |
| T-24 | **Trial farming**: one person creates many tenants (or re-registers) to get repeated 14-day trials | M/M | Trial starts only after verification plus eligibility checks; unique `trial_claims` on verified email and phone (Q-37); atomic evaluation; audited outcomes; unverified registrations get no operational access | Concurrent-claim and re-registration tests |
| T-25 | Abuse of the narrow expired-state exception: recording fake or backdated fee payments to keep operating | L/M | Only the `collect` class is allowed while `expired` (no other writes); existing issued vouchers only; amount ≤ balance; `receivedAt` validated; `subscriptionStateAtRecord` and audit entry on every payment; Owner-only reversal limited to expiry-period payments (Q-38); students see their own receipts | Expired-state allow/deny tests |
| T-26 | False assurance: UI/API says a code or message was "sent" when no provider is configured or the provider rejected it | M/L | `deliveryStatus` reports only provider acceptance, never "delivered" in v1; `503 PROVIDER_NOT_CONFIGURED` otherwise (BR-VER-07) | Delivery-status contract tests |
| T-22 | Backdated or future `paidAt` used to bypass review or confuse reconciliation | M/M | `paidAt` not in the future and not older than `maxPaymentAgeDays` (A-36); reviewer compares against actual EasyPaisa record | Validation tests |
| T-23 | A rejected reference re-used by a different tenant | M/M | Same-tenant-only resubmission rule; cross-tenant attempt refused and audit-flagged (BR-PAY-08) | Cross-tenant resubmission test |

### 4.3 Authentication and sessions
| ID | Threat | L/I | Mitigation | Test hook |
|---|---|---|---|---|
| T-30 | Credential stuffing / brute force | H/H | Rate limit + progressive lockout; argon2id; generic errors; breach-password check (optional) | Rate-limit tests |
| T-31 | Account enumeration (login, reset, invite) | H/L | Uniform responses and timing-aware handling | Response equality tests |
| T-32 | Token theft via XSS | M/H | Access token in memory; refresh in HttpOnly cookie; CSP; output escaping | CSP header test; XSS payload tests |
| T-33 | CSRF on cookie-based refresh/logout | M/M | SameSite, `Origin` check, custom header | CSRF tests |
| T-34 | Refresh-token replay | M/H | Rotation + reuse detection revokes family | Replay test |
| T-35 | OTP brute force / **SMS pumping** (cost abuse) | H/M | Attempt limits, resend cooldown, per-IP/number quotas, CAPTCHA option, provider spend caps | Quota tests |
| T-36 | Password reset poisoning/token leakage | M/H | Single-use hashed tokens, short expiry, base URL from config (not Host header) | Host-header test |
| T-37 | Invitation token guessing/reuse | M/M | High-entropy, hashed, single-use, expiring | Reuse test |
| T-38 | Student invitation intercepted → another person takes over the account | M/H | Single-use, expiring, hashed token delivered to the invited email; owner can revoke; activation audited; account bound to one resident | Takeover/reuse tests |
| T-39 | Accepting an invitation to attach to a different resident or an already-linked resident | M/H | Resident id bound server-side from the invitation, never from the request; unique `residents.userId`; atomic link | Resident-binding tests |

### 4.4 Input handling and application attacks
| ID | Threat | L/I | Mitigation | Test hook |
|---|---|---|---|---|
| T-40 | NoSQL injection via query operators (`{"$ne":…}`) | H/H | zod validation on all inputs; reject object-valued scalars; `mongo-sanitize`-style stripping | Injection payload tests |
| T-41 | Stored XSS in complaints, notices, names | H/M | Output encoding; sanitize rich text if allowed; CSP | Payload tests in UI/e2e |
| T-42 | **File upload abuse** (malware, polyglot, oversized, path traversal) | H/M | Size/type allowlist, magic-byte check, random names, private storage, optional AV scan (Q-22) | Upload abuse tests |
| T-43 | **PDF generation injection/SSRF** via user text | M/M | Server-side PDF library without remote fetch; escape fields; no HTML-to-PDF of user HTML | PDF fuzz tests |
| T-44 | Unauthorized file/PDF access by guessing URLs | H/H | No public URLs; authz + ownership on every download | File IDOR tests |
| T-45 | Regex DoS / expensive queries | M/M | Safe search patterns, pagination caps, timeouts | Load/limit tests |
| T-46 | HTTP parameter pollution / oversized bodies | M/L | Body limits, strict parsing | Tests |
| T-47 | Open redirect / SSRF in webhooks or links | L/M | No user-controlled redirects/URLs fetched server-side | Review |

### 4.5 Data, logging, and operations
| ID | Threat | L/I | Mitigation | Test hook |
|---|---|---|---|---|
| T-50 | Secrets/PII/OTP in logs **[STATED]** | M/H | Redaction config, no body logging for auth/payment routes, dev/test codes go to an in-memory outbox and never to logs, log tests | Log-capture test with sentinel secrets |
| T-51 | Secrets committed to git | M/H | `.env.example` only, git-ignore, secret scanning in CI **[STATED]** | CI secret scan |
| T-52 | Over-privileged DB user / exposed Atlas | M/H | Least-privilege DB user, IP allowlist/private networking, TLS, no public admin | Config review (needs your approval to apply) |
| T-53 | Backup/export leaks | M/H | Encrypted backups, restricted access, export authorized + audited + expiring links | Export authz tests |
| T-54 | Audit log tampering/deletion | L/H | Append-only, restricted privileges, no update/delete API | Negative tests |
| T-55 | Dependency/supply-chain compromise | M/H | Lockfile, `npm audit`, pinned versions, minimal deps, review of new packages | CI audit |
| T-56 | Error messages leak internals | M/M | Central error handler, generic 500s | Error-shape tests |
| T-57 | DoS (API, PDF generation, uploads) | M/M | Rate limits, timeouts, job queue for heavy work, size caps | Load tests |
| T-58 | Destructive script/migration on wrong DB | L/H | Dry-run, env guard, explicit approval **[STATED rule 10]** | Script guard tests |
| T-59 | Data deletion on expiry **[STATED must not happen]** | L/H | No delete code path tied to subscription state | Code search + test that expired tenant data persists |

### 4.6 Privacy and compliance
| ID | Threat | Mitigation |
|---|---|---|
| T-60 | Over-collection of PII (CNIC, guardian data) | Collect only needed fields; CNIC is **never mandatory by default** **[DECIDED, Q-24]**; field-level encryption and masked display if stored; whether it can be required, or images uploaded, is Q-39 |
| T-61 | Super Admin browsing tenant PII | A-10: no routine access; support grants time-boxed + audited |
| T-62 | Minors' data (residents may be under 18) | Guardian-linked handling; minimize; confirm legal requirements (Q-24) |
| T-63 | Data residency / cross-border processing | Decide Atlas region; document (Q-24) |
| T-64 | Default or shared Super Admin credentials / API-based Super Admin creation | Bootstrap script only, env-supplied secrets, no seeded admin, no creation/elevation API, MFA recommended (A-29, Q-30) |

## 5. Security controls checklist (to be tracked per phase)
- [ ] Central authn/authz/gate middleware with route-metadata registry
- [ ] Tenant repository plugin + isolation suite
- [ ] Zod validation with strict stripping on every route
- [ ] argon2id, lockout, rate limits, uniform auth errors
- [ ] Refresh rotation + reuse detection; CSRF protections
- [ ] Security headers (helmet), strict CORS, CSP on SPA
- [ ] Redacted structured logging; no body logging on sensitive routes
- [ ] Audit log append-only for all sensitive actions
- [ ] Payment approval transaction + unique constraints + concurrency test
- [ ] Upload pipeline hardening; authorized file/PDF delivery
- [ ] Env validation; `.env.example` only; secret scan in CI
- [ ] Dependency audit in CI; lockfile committed
- [ ] DB least privilege and network restrictions (needs approval)
- [ ] Backup encryption and restore test (needs approval/cost decision)

## 6. Residual risks (accepted until you decide otherwise)
1. **Manual payment verification is a human control.** Forged proofs may be approved by mistake. Mitigated by process, audit, and optional two-person approval, not by code.
2. **A compromised Super Admin account is high impact.** MFA and separation of duties are recommended but pending Q-30/Q-10.
3. **Shared-database multi-tenancy** relies on application-level isolation; a single missed filter is catastrophic. Mitigated by fail-closed plugin and tests; stronger isolation (database-per-tenant) is deferred as cost/complexity.
4. **SMS/OTP abuse and cost** depends on provider choice and caps (Q-07; provider selection is launch gate LG-05).
6. **Legal, privacy, tax and compliance questions are unresolved** and require qualified local review before launch (LG-02, LG-03). Nothing in these documents is a compliance statement.
5. **Backup capabilities and cost** depend on the Atlas tier and plan; verify current features at decision time (Q-21).

## 7. Security test plan (by phase)
| Phase | Security tests introduced |
|---|---|
| 1 | Secret scan, dependency audit, header tests, env validation, redaction test harness |
| 2 | Auth abuse (lockout, enumeration, replay, CSRF), OTP limits, Super Admin bootstrap guard (no default credentials) |
| 3 | Isolation suite v1, staff scope, invitation abuse, permission escalation |
| 4 | Payment race/duplicate tests, pending-grants-nothing, gate matrix (six states, `collect` class), tampering, admin authz, trial-claim races, delivery-status contract |
| 5–6 | IDOR on residents/vouchers/PDFs, transaction idempotency, double-booking, student invitation binding/takeover |
| 7–8 | Student horizontal access, complaint internal-note leakage, XSS payloads |
| 9 | Export/backup authz, report isolation |
| 10 | Full ASVS L2 review, dependency audit, external pen-test recommendation (cost needs approval) |

Every phase test report lists exact commands run and real results; failures and skipped checks are reported, not hidden **[STATED]**.
