import { randomBytes, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DuplicateEmailError } from '../../src/auth/store.js';
import type { AuthStore, SessionRecord } from '../../src/auth/store.js';
import { must } from '../helpers/must.js';

const MINUTE = 60_000;
const DAY = 86_400_000;
const T0 = new Date('2026-03-01T00:00:00.000Z');
const at = (offsetMs: number): Date => new Date(T0.getTime() + offsetMs);
const POLICY = { maxFailures: 3, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE };
const REFRESH_TTL = 7 * DAY;

const newEmail = (): string => `user-${randomUUID()}@example.com`;
const newHash = (): string => randomBytes(32).toString('hex');

/**
 * Rules every AuthStore implementation must follow. It runs against the in-memory store (fast,
 * unit tests) AND the Mongo store (real replica set, integration tests), so the two cannot drift.
 */
export function defineAuthStoreContract(label: string, getStore: () => AuthStore): void {
  async function newUser(role: 'owner' | 'staff' | 'student' | 'super_admin' = 'owner') {
    return getStore().createUser({
      email: newEmail(),
      passwordHash: '$argon2id$placeholder',
      role,
    });
  }

  async function startSession(
    userId: string,
    overrides: { expiresIn?: number; familyExpiresIn?: number } = {},
  ): Promise<{ session: SessionRecord; hash: string }> {
    const hash = newHash();
    const session = await getStore().createSession({
      familyId: randomUUID(),
      userId,
      refreshTokenHash: hash,
      expiresAt: at(overrides.expiresIn ?? REFRESH_TTL),
      familyExpiresAt: at(overrides.familyExpiresIn ?? 30 * DAY),
    });
    return { session, hash };
  }

  describe(`${label}: users`, () => {
    it('creates a user with safe defaults and a lower-cased email', async () => {
      const email = `Mixed.${randomUUID()}@Example.com`;

      const user = await getStore().createUser({ email, passwordHash: 'hash', role: 'staff' });

      expect(user.email).toBe(email.toLowerCase());
      expect(user).toMatchObject({
        role: 'staff',
        status: 'active',
        tokenVersion: 0,
        failedLoginCount: 0,
        firstFailedLoginAt: null,
        lockedUntil: null,
        lastLoginAt: null,
      });
    });

    it('finds users by email (any case) and by id, and returns null for unknown ones', async () => {
      const user = await newUser();

      expect((await getStore().findUserByEmail(user.email.toUpperCase()))?.id).toBe(user.id);
      expect((await getStore().findUserById(user.id))?.email).toBe(user.email);
      expect(await getStore().findUserByEmail(newEmail())).toBeNull();
      expect(await getStore().findUserById('0'.repeat(24))).toBeNull();
      expect(await getStore().findUserById('not-an-id')).toBeNull();
    });

    it('rejects a duplicate email, ignoring letter case', async () => {
      const user = await newUser();

      await expect(
        getStore().createUser({
          email: user.email.toUpperCase(),
          passwordHash: 'other',
          role: 'student',
        }),
      ).rejects.toBeInstanceOf(DuplicateEmailError);
    });

    it('counts users by role', async () => {
      const before = await getStore().countUsersByRole('student');
      await newUser('student');
      await newUser('student');

      expect(await getStore().countUsersByRole('student')).toBe(before + 2);
    });

    it('updates status and token version', async () => {
      const user = await newUser();

      await getStore().setUserStatus(user.id, 'disabled');
      await getStore().incrementTokenVersion(user.id);
      await getStore().incrementTokenVersion(user.id);

      const reloaded = must(await getStore().findUserById(user.id));
      expect(reloaded.status).toBe('disabled');
      expect(reloaded.tokenVersion).toBe(3);
    });
  });

  describe(`${label}: failed-login lockout`, () => {
    it('locks the account when the limit is reached and keeps the original lock time', async () => {
      const user = await newUser();

      const first = await getStore().recordFailedLogin(user.id, at(0), POLICY);
      const second = await getStore().recordFailedLogin(user.id, at(1000), POLICY);
      const third = await getStore().recordFailedLogin(user.id, at(2000), POLICY);

      expect(first).toEqual({ failedLoginCount: 1, locked: false });
      expect(second).toEqual({ failedLoginCount: 2, locked: false });
      expect(third).toEqual({ failedLoginCount: 3, locked: true });
      const locked = must(await getStore().findUserById(user.id));
      expect(locked.lockedUntil?.getTime()).toBe(at(2000 + POLICY.lockMs).getTime());

      await getStore().recordFailedLogin(user.id, at(3000), POLICY);
      const still = must(await getStore().findUserById(user.id));
      expect(still.lockedUntil?.getTime()).toBe(at(2000 + POLICY.lockMs).getTime());
    });

    it('starts a fresh window after the previous one expired', async () => {
      const user = await newUser();
      await getStore().recordFailedLogin(user.id, at(0), POLICY);
      await getStore().recordFailedLogin(user.id, at(1000), POLICY);

      const later = await getStore().recordFailedLogin(user.id, at(16 * MINUTE), POLICY);

      expect(later).toEqual({ failedLoginCount: 1, locked: false });
    });

    it('resets the counters and the lock on a successful login', async () => {
      const user = await newUser();
      for (let i = 0; i < 3; i += 1) await getStore().recordFailedLogin(user.id, at(i), POLICY);

      await getStore().recordSuccessfulLogin(user.id, at(5000));

      const reloaded = must(await getStore().findUserById(user.id));
      expect(reloaded).toMatchObject({
        failedLoginCount: 0,
        firstFailedLoginAt: null,
        lockedUntil: null,
      });
      expect(reloaded.lastLoginAt?.getTime()).toBe(at(5000).getTime());
    });
  });

  describe(`${label}: refresh sessions`, () => {
    it('stores a new session as unused and active', async () => {
      const user = await newUser();

      const { session, hash } = await startSession(user.id);

      expect(session).toMatchObject({
        userId: user.id,
        refreshTokenHash: hash,
        parentId: null,
        usedAt: null,
        revokedAt: null,
        revokedReason: null,
      });
      expect(await getStore().isFamilyActive(session.familyId, at(0))).toBe(true);
    });

    it('rotates once: the successor stays in the family and records its parent', async () => {
      const user = await newUser();
      const { session, hash } = await startSession(user.id);
      const nextHash = newHash();

      const result = await getStore().rotateSession({
        currentHash: hash,
        nextHash,
        now: at(DAY),
        refreshTtlMs: REFRESH_TTL,
      });

      expect(result.kind).toBe('rotated');
      if (result.kind !== 'rotated') return;
      expect(result.session.familyId).toBe(session.familyId);
      expect(result.session.parentId).toBe(session.id);
      expect(result.session.refreshTokenHash).toBe(nextHash);
      expect(result.session.expiresAt.getTime()).toBe(at(DAY + REFRESH_TTL).getTime());
      expect(await getStore().isFamilyActive(session.familyId, at(DAY))).toBe(true);
    });

    it('caps the successor lifetime at the absolute family limit', async () => {
      const user = await newUser();
      const { hash } = await startSession(user.id, { familyExpiresIn: 10 * DAY });

      const result = await getStore().rotateSession({
        currentHash: hash,
        nextHash: newHash(),
        now: at(6 * DAY),
        refreshTtlMs: REFRESH_TTL,
      });

      expect(result.kind).toBe('rotated');
      if (result.kind !== 'rotated') return;
      expect(result.session.expiresAt.getTime()).toBe(at(10 * DAY).getTime());
    });

    it('detects reuse, revokes the family first, and then rejects the successor too', async () => {
      const user = await newUser();
      const { session, hash } = await startSession(user.id);
      const nextHash = newHash();
      await getStore().rotateSession({
        currentHash: hash,
        nextHash,
        now: at(DAY),
        refreshTtlMs: REFRESH_TTL,
      });

      const replay = await getStore().rotateSession({
        currentHash: hash,
        nextHash: newHash(),
        now: at(2 * DAY),
        refreshTtlMs: REFRESH_TTL,
      });

      expect(replay).toEqual({
        kind: 'reuse_detected',
        familyId: session.familyId,
        userId: user.id,
      });
      expect(await getStore().isFamilyActive(session.familyId, at(2 * DAY))).toBe(false);
      const successor = await getStore().rotateSession({
        currentHash: nextHash,
        nextHash: newHash(),
        now: at(2 * DAY),
        refreshTtlMs: REFRESH_TTL,
      });
      expect(successor).toEqual({ kind: 'invalid' });
    });

    it('returns invalid for unknown, expired and past-the-absolute-limit tokens', async () => {
      const user = await newUser();
      const expired = await startSession(user.id, { expiresIn: DAY });
      const pastLimit = await startSession(user.id, { familyExpiresIn: 2 * DAY });
      const rotate = (currentHash: string, now: Date) =>
        getStore().rotateSession({
          currentHash,
          nextHash: newHash(),
          now,
          refreshTtlMs: REFRESH_TTL,
        });

      expect(await rotate(newHash(), at(0))).toEqual({ kind: 'invalid' });
      expect(await rotate(expired.hash, at(2 * DAY))).toEqual({ kind: 'invalid' });
      expect(await rotate(pastLimit.hash, at(3 * DAY))).toEqual({ kind: 'invalid' });
    });

    it('revokes a family by token hash, and reports false for an unknown hash', async () => {
      const user = await newUser();
      const { session, hash } = await startSession(user.id);

      expect(await getStore().revokeFamilyByTokenHash(newHash(), 'logout', at(0))).toBe(false);
      expect(await getStore().revokeFamilyByTokenHash(hash, 'logout', at(0))).toBe(true);

      expect(await getStore().isFamilyActive(session.familyId, at(0))).toBe(false);
      expect(
        await getStore().rotateSession({
          currentHash: hash,
          nextHash: newHash(),
          now: at(1000),
          refreshTtlMs: REFRESH_TTL,
        }),
      ).toEqual({ kind: 'invalid' });
    });

    it('stops reporting a family as active after its token expired', async () => {
      const user = await newUser();
      const { session } = await startSession(user.id, { expiresIn: DAY });

      expect(await getStore().isFamilyActive(session.familyId, at(DAY - 1))).toBe(true);
      expect(await getStore().isFamilyActive(session.familyId, at(DAY + 1))).toBe(false);
    });

    it('keeps other families untouched when one is revoked', async () => {
      const user = await newUser();
      const one = await startSession(user.id);
      const two = await startSession(user.id);

      await getStore().revokeFamily(one.session.familyId, 'logout', at(0));

      expect(await getStore().isFamilyActive(one.session.familyId, at(0))).toBe(false);
      expect(await getStore().isFamilyActive(two.session.familyId, at(0))).toBe(true);
    });

    it('lets exactly one of several concurrent rotations of the same token succeed', async () => {
      const user = await newUser();
      const { session, hash } = await startSession(user.id);

      const results = await Promise.all(
        Array.from({ length: 8 }, () =>
          getStore().rotateSession({
            currentHash: hash,
            nextHash: newHash(),
            now: at(DAY),
            refreshTtlMs: REFRESH_TTL,
          }),
        ),
      );

      expect(results.filter((r) => r.kind === 'rotated')).toHaveLength(1);
      expect(results.filter((r) => r.kind === 'reuse_detected')).toHaveLength(7);
      // The loser's reuse detection revoked the family, including the winner's new token.
      expect(await getStore().isFamilyActive(session.familyId, at(DAY))).toBe(false);
      const winner = results.find((r) => r.kind === 'rotated');
      expect(winner?.kind).toBe('rotated');
      if (winner?.kind === 'rotated') {
        expect(
          await getStore().rotateSession({
            currentHash: winner.session.refreshTokenHash,
            nextHash: newHash(),
            now: at(DAY),
            refreshTtlMs: REFRESH_TTL,
          }),
        ).toEqual({ kind: 'invalid' });
      }
    });
  });
}
