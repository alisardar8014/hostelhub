import mongoose from 'mongoose';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createOwnerInvitationModel,
  generateOwnerInvitationToken,
  hashOwnerInvitationToken,
  OWNER_INVITATION_TTL_MS,
} from '../../src/onboarding/owner-invitations.js';

describe('Owner invitation foundation', () => {
  const connections: mongoose.Connection[] = [];

  afterEach(async () => {
    await Promise.all(connections.map((connection) => connection.close()));
    connections.length = 0;
  });

  it('generates a cryptographically random URL-safe token', () => {
    const first = generateOwnerInvitationToken();
    const second = generateOwnerInvitationToken();

    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(second).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first).not.toBe(second);
  });

  it('stores a fixed-length SHA-256 hash rather than the raw token', () => {
    const token = generateOwnerInvitationToken();
    const hash = hashOwnerInvitationToken(token);

    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toBe(token);
    expect(hashOwnerInvitationToken(token)).toBe(hash);
  });

  it('rejects malformed tokens before hashing', () => {
    expect(() => hashOwnerInvitationToken('short')).toThrow('Invalid owner invitation token.');
  });

  it('uses the approved 48-hour invitation lifetime', () => {
    expect(OWNER_INVITATION_TTL_MS).toBe(48 * 60 * 60 * 1000);
  });

  it('defines unique token-hash and hostel-state indexes', () => {
    const connection = mongoose.createConnection();
    connections.push(connection);

    const model = createOwnerInvitationModel(connection);
    const indexes = model.schema.indexes();

    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining([{ tokenHash: 1 }, expect.objectContaining({ unique: true })]),
        expect.objectContaining([{ hostelId: 1, consumedAt: 1, expiresAt: 1 }, expect.any(Object)]),
      ]),
    );
  });

  it('keeps invitation records strict and does not define a TTL deletion index', () => {
    const connection = mongoose.createConnection();
    connections.push(connection);

    const model = createOwnerInvitationModel(connection);
    const indexes = model.schema.indexes();

    expect(model.schema.options.strict).toBe('throw');
    expect(indexes.some(([, options]) => 'expireAfterSeconds' in options)).toBe(false);
  });
});
