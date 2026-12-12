import { describe, expect, it } from 'vitest';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@hostelhub/contracts';
import { createPasswordHasher, validateNewPassword } from '../../src/auth/password.js';

const hasher = createPasswordHasher({ memoryKiB: 64, passes: 1, parallelism: 1 });

describe('password hashing (Argon2id)', () => {
  it('produces a self-describing argon2id hash that never contains the password', async () => {
    const encoded = await hasher.hash('correct horse battery staple');

    expect(encoded).toMatch(/^\$argon2id\$v=19\$m=64,t=1,p=1\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/);
    expect(encoded).not.toContain('correct horse');
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const encoded = await hasher.hash('correct horse battery staple');

    expect(await hasher.verify('correct horse battery staple', encoded)).toBe(true);
    expect(await hasher.verify('correct horse battery stapl', encoded)).toBe(false);
    expect(await hasher.verify('', encoded)).toBe(false);
  });

  it('uses a fresh random salt for every hash', async () => {
    const first = await hasher.hash('same password value');
    const second = await hasher.hash('same password value');

    expect(first).not.toBe(second);
    expect(await hasher.verify('same password value', first)).toBe(true);
    expect(await hasher.verify('same password value', second)).toBe(true);
  });

  it('handles non-ASCII passwords', async () => {
    const encoded = await hasher.hash('pässwörd-密码-🔐-long-enough');

    expect(await hasher.verify('pässwörd-密码-🔐-long-enough', encoded)).toBe(true);
    expect(await hasher.verify('passwörd-密码-🔐-long-enough', encoded)).toBe(false);
  });

  it('reads the cost parameters from the stored hash, so older hashes keep working', async () => {
    const stronger = createPasswordHasher({ memoryKiB: 128, passes: 2, parallelism: 1 });
    const encoded = await stronger.hash('parameter upgrade check');

    expect(await hasher.verify('parameter upgrade check', encoded)).toBe(true);
  });

  it('returns false (never throws) for malformed or hostile stored hashes', async () => {
    const malformed = [
      '',
      'plaintext-password',
      '$2b$10$abcdefghijklmnopqrstuvwxyz0123456789012345678901234567',
      '$argon2id$v=19$m=64,t=1,p=1$notbase64!!$alsobad',
      '$argon2id$v=19$m=99999999,t=1,p=1$c29tZXNhbHQ$aGFzaA',
      '$argon2id$v=19$m=64,t=999,p=1$c29tZXNhbHQ$aGFzaA',
      '$argon2i$v=19$m=64,t=1,p=1$c29tZXNhbHQ$aGFzaA',
    ];
    for (const value of malformed) {
      expect(await hasher.verify('anything', value)).toBe(false);
    }
  });

  it('verifyDummy always returns false', async () => {
    expect(await hasher.verifyDummy('some password')).toBe(false);
    expect(await hasher.verifyDummy('some password')).toBe(false);
  });
});

describe('validateNewPassword', () => {
  it('accepts a password within the allowed length', () => {
    expect(validateNewPassword('a-long-enough-passphrase', 'admin@example.com')).toBeNull();
  });

  it('rejects a password that is too short or too long', () => {
    expect(
      validateNewPassword('x'.repeat(PASSWORD_MIN_LENGTH - 1), 'a@example.com'),
    ).not.toBeNull();
    expect(
      validateNewPassword('x'.repeat(PASSWORD_MAX_LENGTH + 1), 'a@example.com'),
    ).not.toBeNull();
    expect(validateNewPassword('x'.repeat(PASSWORD_MIN_LENGTH), 'a@example.com')).toBeNull();
  });

  it('rejects a password equal to the email address', () => {
    expect(validateNewPassword('admin@example.com', 'ADMIN@example.com')).not.toBeNull();
  });
});
