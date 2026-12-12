# HostelHub — Data Model Proposal (Phase 0)

| Field | Value |
|---|---|
| Status | **DRAFT v3 — updated with your 2026-10-17 decisions; no schema exists. Not final until approved.** |
| Legend | **[STATED]** from brief · **[PROPOSED]** my design · `A-*`/`Q-*` see [requirements.md](requirements.md) |

## 1. Conventions

- IDs: MongoDB `ObjectId`. Public-facing ids are the same ObjectId strings; never rely on secrecy of ids for security.
- Every tenant-owned document has `tenantId` (and `branchId` when branch-scoped), `createdAt`, `updatedAt`, `createdBy`, and `deletedAt` (soft delete, A-11).
- Money = integer **paisa** (A-02). Field names end with `Paisa`.
- Timestamps UTC (A-03). Calendar dates without time (e.g., `dueDate`) stored as `YYYY-MM-DD` strings in PKT or as UTC midnight with a documented convention — decision at Phase 1.
- Index notation: `{a:1,b:1}`; **U** = unique, **PU** = partial unique.
- All tenant-owned indexes **start with `tenantId`**.
- Hierarchy: **Tenant → Branch** **[DECIDED, Q-01]**. A tenant is one hostel-owning organization with one or more branches; all branch data stays tenant-scoped.

## 2. Relationship overview

```mermaid
erDiagram
  TENANT ||--o{ BRANCH : has
  TENANT ||--|| SUBSCRIPTION : has
  SUBSCRIPTION ||--o{ SUBSCRIPTION_PERIOD : ledger
  SUBSCRIPTION ||--o{ SUBSCRIPTION_PAYMENT : receives
  SUBSCRIPTION_PAYMENT ||--o| SUBSCRIPTION_PERIOD : "extends once"
  PLAN ||--o{ SUBSCRIPTION_PAYMENT : "snapshot of"
  TENANT ||--o{ USER : owns
  USER ||--o| STAFF_MEMBER : is
  USER ||--o| RESIDENT : "login for"
  BRANCH ||--o{ ROOM : has
  ROOM ||--o{ BED : has
  RESIDENT ||--o{ GUARDIAN : has
  RESIDENT ||--o{ BOOKING : has
  BED ||--o{ BOOKING : occupied-by
  RESIDENT ||--o{ VOUCHER : billed
  VOUCHER ||--o{ FEE_PAYMENT : paid-by
  FEE_PAYMENT ||--|| RECEIPT : produces
  RESIDENT ||--o{ COMPLAINT : files
  RESIDENT ||--o{ LEAVE_REQUEST : requests
  BRANCH ||--o{ EXPENSE : incurs
  BRANCH ||--o{ NOTICE : publishes
  BRANCH ||--o{ VISITOR : logs
```

`SUBSCRIPTION_PAYMENT` / `SUBSCRIPTION_PERIOD` (SaaS billing) and `FEE_PAYMENT` / `RECEIPT` (resident fees) are intentionally unrelated **[STATED]**.

## 3. Platform collections (no `tenantId`, or tenant-referencing only)

### 3.1 `users`
| Field | Notes |
|---|---|
| `email` (normalized), `phone` (E.164) | login email; phone for verification |
| `passwordHash` | argon2id; never returned by any query (`select:false`) |
| `role` | `super_admin \| owner \| staff \| student` |
| `tenantId` | `null` for `super_admin`; set server-side for others (A-15) |
| `emailVerifiedAt`, `phoneVerifiedAt` | independent flags **[STATED]** |
| `status` | `active \| invited \| disabled` |
| `platformPermissions[]` | Super Admin only: `payments.review`, `config.write`, `tenants.suspend`, `hostel.verify`, `audit.read`, `support.access` (Q-10). Set only by the bootstrap script (A-29). |
| `failedLoginCount`, `lockedUntil`, `lastLoginAt` | |
| `tokenVersion` | bump to revoke access tokens |

Indexes: `{email:1}` **U** (case-insensitive collation); `{phone:1}` **PU** where `role ∈ {owner, super_admin}` and phone exists (A-30; staff/students may share a phone); `{tenantId:1, role:1}`.

Principal note: for `role = student`, `residentId` is **resolved server-side** from `residents.userId` on each authenticated request; it is never read from the request or trusted from the token alone.

### 3.2 `sessions`
`userId`, `refreshTokenHash`, `familyId`, `expiresAt`, `revokedAt`, `userAgent`, `ip`. Indexes: `{refreshTokenHash:1}` U; `{userId:1}`; TTL on `expiresAt`.

### 3.3 `verification_challenges`
`userId`, `channel (email|phone)`, `target`, `codeHash`, `attempts`, `expiresAt`, `consumedAt`, `purpose (verify|reset|invite)`. TTL index on `expiresAt`. Plaintext codes are never stored or logged.

### 3.4 `plans` **[STATED config]**
`code`, `name`, `interval (monthly|yearly)`, `pricePaisa`, `limits {maxActiveResidents, maxBranches, maxStaff?}` (values: Q-04b, entered by Super Admin), `features[]`, `active`, `version`, `effectiveFrom`. Index: `{code:1, version:1}` U. No prices are specified in docs or seeds beyond obviously fake test values.

### 3.5 `platform_config` (singleton, versioned)
`trial {durationDays, maxActiveResidents, maxBranches}`, `grace {days}`, `payment {instructionsMarkdown, recipient{name, numberDisplay}, reviewTarget{minBusinessDays, maxBusinessDays, displayText}, referenceFormat, maxPaymentAgeDays}` (recipient and review target configurable, **[DECIDED, Q-25]**; the target is display-only, never a guarantee), `proof {maxBytes, allowedTypes[]}`, `otp {...}`, `auth {lockout{...}}` (A-34), `complaints {reopenWindowDays, autoCloseDays}` (A-35; platform defaults, per-tenant override decided in Phase 7), `version`, `updatedBy`. Every change also writes `audit_logs` with before/after.

### 3.6 `audit_logs` **[STATED]**
`at`, `actorId`, `actorRole`, `tenantId?`, `action`, `entityType`, `entityId`, `before?`, `after?`, `reason?`, `ip`, `requestId`. Append-only. Indexes: `{at:-1}`; `{tenantId:1, at:-1}`; `{entityType:1, entityId:1, at:-1}`; `{actorId:1, at:-1}`. Redaction list ensures no secrets. Super Admin reads of the log are themselves recorded as `audit.read` entries (BR-SAD-07).

### 3.7 `support_access_grants` **[PROPOSED, A-10]**
`tenantId`, `grantedByOwnerId`, `grantedToAdminId`, `scope`, `expiresAt`, `revokedAt`, `reason`. Time-boxed and audited.

### 3.8 `job_runs`, `counters`
`job_runs`: `name`, `lockedUntil`, `lastRunAt`. `counters`: `{tenantId, branchId, key}` U with atomic `$inc` for voucher/receipt numbers (A-17); `tenantId`/`branchId` are null for platform counters (subscription receipt numbers).

### 3.9 `support_requests` **[PROPOSED, Q-32]**
`tenantId`, `createdBy`, `topic (billing|access|other)`, `message`, `status (open|answered|closed)`, `answeredBy?`, `answeredAt?`. Available to owners in every subscription state (billing/support path). Indexes: `{tenantId:1, createdAt:-1}`; `{status:1, createdAt:1}`. Contains no secrets; the UI warns never to include PINs/passwords/OTPs.

## 4. Tenancy and subscription

### 4.1 `tenants`
| Field | Notes |
|---|---|
| `name`, `ownerUserId` | one hostel-owning organization; primary owner (Q-31 co-owners) |
| `hostelVerification` | `{status: unverified\|pending_review\|verified\|rejected, reviewedBy, reviewedAt, reason}` — **separate** from subscription **[STATED]**; tenant-level **[DECIDED, Q-01]**; review process per Q-02. This is the "tenant verification" that stays separate from account verification and subscription state |
| `status` | `active \| closed` (account lifecycle only; **not** subscription state). Closing/deleting a tenant is **not defined in v1** (no deletion; Q-11). |
| `contact` | business contact details |

Indexes: `{ownerUserId:1}` U; `{hostelVerification.status:1}`.

### 4.2 `branches` (tenant-owned)
`tenantId`, `name`, `address`, `city`, `contact`, `status`, `gender?`(Q). Indexes: `{tenantId:1, name:1}` U (PU on non-deleted).

### 4.3 `subscriptions` (one per tenant)
| Field | Notes |
|---|---|
| `tenantId` | U |
| `planSnapshot` | current plan code/version/price/limits |
| `trial {startedAt, endsAt, limitsSnapshot{maxActiveResidents,maxBranches}, eligibility{status: pending\|eligible\|ineligible, checkedAt, reasonCode}}` | **[STATED]**. `startedAt`/`endsAt` are **null until the trial starts**, which happens only after required verification and successful eligibility checks **[DECIDED, Q-34]**; limits are snapshotted at trial start |
| `currentPeriod {start, end, graceDaysSnapshot, graceEndsAt, planSnapshot}` | null until first approved payment. Denormalizes the **latest-ending** period of the ledger (used for state, BR-SUB-02/§5.5); the period covering `now` is looked up in `subscription_periods` for plan limits |
| `suspended {at, by, reason}` | null if not suspended |
| `lastTransitionPersistedState` | what the job last recorded (derived state is authoritative) |
| `version` | optimistic concurrency |

There is **no client-writable `status` field**; effective state is computed (BR-SUB-01) and is one of six values; `trial_pending` means no trial has started and no paid period exists. Index: `{tenantId:1}` U; `{ 'currentPeriod.end':1 }`, `{ 'trial.endsAt':1 }` for the job.

### 4.4 `subscription_payments` (SaaS billing) **[STATED]**
| Field | Notes |
|---|---|
| `tenantId`, `submittedBy` | server-set |
| `planSnapshot`, `expectedAmountPaisa` | **server-computed** |
| `claimedAmountPaisa?` | owner-entered, advisory only |
| `method` | `easypaisa_manual` (extensible) |
| `reference`, `referenceNormalized` | transaction reference |
| `paidAt` | payment time claimed by owner; validated: not in the future, not older than `maxPaymentAgeDays` (A-36) |
| `proofFileId?` | optional proof |
| `status` | `pending \| approved \| rejected \| withdrawn` |
| `review {reviewerId, reviewedAt, verifiedAmountPaisa, excessPaisa, decision, reason}` | stored on decision **[STATED]**; `excessPaisa = max(0, verified − expected)`; approval requires `verified ≥ expected` (BR-PAY-10); `reason` is mandatory on rejection |
| `receiptNumber?` | assigned on approval from a platform counter; renders the subscription payment receipt (Q-40, BR-PAY-17) |
| `submittedAt` | |

Indexes / constraints:
- **PU** `{referenceNormalized:1}` where `status ∈ {pending, approved}` — duplicate transaction guard (A-18).
- Rejected references: not covered by the index by design, so the **same tenant** may resubmit; a service check refuses a rejected reference from a **different** tenant and writes an audit flag (BR-PAY-08).
- **PU** `{tenantId:1}` where `status = pending` — one pending per tenant (A-24).
- `{status:1, submittedAt:1}` for the review queue; `{tenantId:1, submittedAt:-1}`.
- Transition guard in code: `findOneAndUpdate({_id, status:'pending'}, …)`; zero matches ⇒ already decided.

### 4.5 `subscription_periods` (immutable ledger) **[STATED duplicate-extension rule]**
`tenantId`, `sourcePaymentId`, `sequence`, `planSnapshot`, `periodStart`, `periodEnd`, `graceDaysSnapshot`, `createdBy`, `createdAt`. Periods may stack (early renewal); `periodStart` follows BR §5.5 rule 6.
Constraints: **U** `{sourcePaymentId:1}` — a payment can create at most one period, making duplicate extension physically impossible; `{tenantId:1, periodEnd:-1}`.

### 4.6 `trial_claims` **[PROPOSED, Q-37]**
`kind (email|phone)`, `valueHash` (normalized value, keyed hash — the raw value is not duplicated here), `tenantId`, `claimedAt`. Constraint: **U** `{kind:1, valueHash:1}` — a verified email or phone can start at most one trial platform-wide; the claims and the `trial_pending → trialing` transition are written in one transaction, so concurrent attempts yield at most one trial. No claim is created when a check fails. Rows are never deleted by expiry.

## 5. People and access (tenant-owned)

### 5.1 `invitations`
`tenantId`, `role (staff|student)`, `target (email/phone)`, `tokenHash`, `branchIds[]`, `permissions[]?`, `residentId` (**required when `role = student`**; bound server-side, never taken from the accept request), `invitedBy`, `expiresAt`, `status (pending|accepted|revoked|expired)`. Indexes: `{tokenHash:1}` U; `{tenantId:1, status:1}`; PU `{tenantId:1, target:1}` where pending.

### 5.2 `staff_members`
`tenantId`, `userId` U, `branchIds[]` (**≥ 1**), `permissions[]` (apply uniformly to all assigned branches, BR-PRM-02), `presetName?`, `status`. Permission keys listed in [business-rules §9.2](business-rules.md).

## 6. Hostel operations (tenant + branch scoped)

### 6.1 `rooms`
`tenantId`, `branchId`, `number`, `floor`, `type`, `capacity`, `status`. U `{tenantId, branchId, number}` (non-deleted).

### 6.2 `beds`
`tenantId`, `branchId`, `roomId`, `label`, `status (available|maintenance)`. U `{tenantId, roomId, label}`. Sum of beds ≤ room `capacity` enforced in service (transaction).

### 6.3 `residents`
`tenantId`, `branchId`, `userId?` (portal login), `fullName`, `phone`, `cnic?` (optional; **never mandatory by default** **[DECIDED, Q-24]**; whether it can be made required or accompanied by an image is Q-39; if stored, field-level encryption **[PROPOSED]**), `dob?`, `institution/workplace?`, `address`, `status (prospect|active|checked_out|archived)`, `photoFileId?`, `profileEditable{...}`. Indexes: `{tenantId, branchId, status}`; `{userId:1}` PU where userId exists (one account ↔ one resident, BR-STU-10); `{tenantId, phone}`.

### 6.4 `guardians`
`tenantId`, `residentId`, `name`, `relation`, `phone`, `address?`, `isPrimary`. Index: `{tenantId, residentId}`.

### 6.5 `bookings`
`tenantId`, `branchId`, `residentId`, `bedId`, `startDate`, `endDate?`, `checkedInAt?`, `checkedOutAt?`, `status (reserved|checked_in|checked_out|cancelled)`, `rentSnapshot`, `notes`.
Constraints: **PU** `{bedId:1}` where `status ∈ {reserved, checked_in}` — a bed cannot be double-booked; **PU** `{tenantId, residentId}` where `status ∈ {reserved, checked_in}` — one live booking per resident (A-15). Active-resident count = `status = checked_in` (A-19).

## 7. Resident fees (separate from SaaS billing) **[STATED]**

### 7.1 `fee_structures`
`tenantId`, `branchId?`, `name`, `components[{code,label,amountPaisa,type}]`, `cadence`, `active`, `version`. Details pending Q-15.

### 7.2 `vouchers`
`tenantId`, `branchId`, `residentId`, `number`, `period {from,to}`, `dueDate`, `lines[{code,label,amountPaisa}]`, `adjustments[{label,amountPaisa,reason,by,at}]`, `totalPaisa`, `paidPaisa`, `balancePaisa`, `status (draft|issued|partially_paid|paid|void)`, `issuedAt`, `issuedBy`, `voidedAt?`, `voidReason?`, `deletedAt?` (soft-discarded **drafts only**, A-32), `snapshot` (for PDF). Void requires net payments = 0 (A-32).
Indexes: **U** `{tenantId, branchId, number}` (PU where issued); `{tenantId, residentId, status}`; `{tenantId, branchId, dueDate, status}`; PU `{tenantId, residentId, period.from, period.to}` where `status ≠ void` to avoid duplicate monthly vouchers **[PROPOSED]**.

### 7.3 `fee_payments` (append-only)
`tenantId`, `branchId`, `voucherId`, `residentId`, `kind (payment|reversal)`, `amountPaisa (>0)`, `method` (configurable label for money received outside the system; never processed or verified here, BR-FEE-11), `receivedAt`, `receivedBy`, `subscriptionStateAtRecord` (effective subscription state when recorded — audit evidence for recording while `expired`, BR-EXP-05), `note`, `idempotencyKey`, `reversalOf?`, `reversalReason?`. Indexes: PU `{tenantId, idempotencyKey}`; `{tenantId, voucherId}`; `{tenantId, receivedAt}`.

### 7.4 `receipts`
`tenantId`, `branchId`, `paymentId` U, `kind (payment|reversal)` (A-33), `number` (U per branch), `snapshot`. Immutable.

### 7.5 `expenses`
`tenantId`, `branchId`, `category`, `amountPaisa`, `date`, `description`, `attachmentFileId?`, `recordedBy`. Index `{tenantId, branchId, date}`.

## 8. Student/staff services

### 8.1 `complaints`
`tenantId`, `branchId`, `residentId`, `category`, `title`, `description`, `status`, `assigneeStaffId?`, `history[{from,to,actorId,at,note}]` (append-only), `comments[{visibility: public|internal, authorId, body, at}]`, `reopenCount`. (No attachments in v1, A-35.) Indexes: `{tenantId, residentId, createdAt:-1}`; `{tenantId, branchId, status, createdAt:-1}`; `{tenantId, assigneeStaffId, status}`. Large comment threads may move to a separate collection later.

### 8.2 `leave_requests`
`tenantId`, `branchId`, `residentId`, `from`, `to`, `reason`, `status (pending|approved|rejected|cancelled)`, `decision {by, at, reason}`. Index `{tenantId, residentId, createdAt:-1}`, `{tenantId, branchId, status}`.

### 8.3 `visitors`
`tenantId`, `branchId`, `residentId`, `visitorName`, `idRef?`, `purpose`, `checkInAt`, `checkOutAt?`, `loggedBy`. Index `{tenantId, branchId, checkInAt:-1}`.

### 8.4 `notices`
`tenantId`, `branchId?`, `title`, `body` (sanitized), `audience {type: tenant|branch|residents, residentIds[]?}`, `status`, `publishedAt`, `publishedBy`. Index `{tenantId, status, publishedAt:-1}`.

### 8.5 `notifications`
`tenantId?`, `userId`, `type`, `payloadSafe`, `readAt?`, `createdAt`. Index `{userId, readAt, createdAt:-1}`; TTL policy TBD.

### 8.6 `files`
`tenantId?`, `ownerType`, `ownerId`, `storageKey` (tenant-prefixed), `mime`, `sizeBytes`, `sha256`, `uploadedBy`, `purpose (payment_proof|resident_photo|expense|template_logo|resident_document)` (`resident_document` exists only if Q-39 allows resident documents; complaints have no attachments in v1). Access only via authorized endpoints through the private `FileStore` abstraction; **no public access to student documents, payment proofs, vouchers or receipts** **[DECIDED, Q-22]**.

### 8.7 `data_export_jobs` **[PROPOSED, Q-11]**
`tenantId`, `requestedBy`, `scope`, `format`, `status`, `fileId?`, `expiresAt`. Audited.

### 8.8 `document_templates` **[PROPOSED, Q-40; PKR only]**
`kind (resident_voucher|resident_receipt|subscription_receipt)`, `tenantId` (null for the platform's subscription-receipt template), `fields {businessName, address, contact, footerNote, logoFileId?}`, `version`, `updatedBy`. Layout is fixed; only text fields and an optional logo are editable. No tax rate or tax field is stored or computed (**[DECIDED, Q-29]**; LG-02). Index: **U** `{tenantId:1, kind:1}`.

## 9. Integrity guarantees summary

| Guarantee | Mechanism |
|---|---|
| One decision per subscription payment | Conditional update `status: pending → …` |
| No duplicate extension | **U** `subscription_periods.sourcePaymentId` + transaction |
| No duplicate transaction reference | PU on normalized reference (pending/approved) |
| Pending grants nothing | No access code reads pending payments; derived state uses periods only |
| No double-booked bed | PU `bookings.bedId` on live statuses |
| Unique numbering | `counters` with atomic `$inc` + U number index |
| Idempotent fee payments | PU `{tenantId, idempotencyKey}` |
| No cross-tenant reads | Fail-closed repository plugin + tenant-leading indexes |
| Append-only history | Audit log, payments, complaint history, subscription periods |
| One trial per verified email/phone | **U** `trial_claims {kind, valueHash}` + transaction (Q-37) |
| Trial never starts without verification | State function requires `trial.startedAt`, set only by the verification-completion handler |
| Expired-state recording is traceable | `fee_payments.subscriptionStateAtRecord` + audit entry (BR-EXP-05) |

## 10. Migration and seed policy **[STATED]**
- Every migration has `up` and `down`, a dry-run mode, and is idempotent.
- Seeds use fake data only (fake plan prices, fake account numbers, `example.com` emails); never real numbers.
- Running anything against a non-local database requires your explicit approval.

## 11. Open data-model questions
Status and recommended defaults for every item are in [decision-register.md](decision-register.md). Items that still change this model if answered differently: Q-01 (hierarchy), Q-04b (plan limits), Q-08 (active-resident definition), Q-12 (student identity), Q-14/15/16/17 (fee model), Q-18 (complaint fields), Q-24/Q-39 (CNIC and documents), Q-31 (co-owners), Q-37 (trial claims), Q-40 (templates).
