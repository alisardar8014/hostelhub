import { createDecipheriv } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { encryptCnic, maskCnic } from '../../src/hostels/pii.js';

const TEST_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const TEST_CNIC = '1234512345671';

function decryptCnic(value: string, keyHex: string): string {
  const [ivHex, tagHex, encryptedHex] = value.split(':');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    Buffer.from(keyHex, 'hex'),
    Buffer.from(ivHex!, 'hex'),
  );

  decipher.setAuthTag(Buffer.from(tagHex!, 'hex'));

  return Buffer.concat([
    decipher.update(Buffer.from(encryptedHex!, 'hex')),
    decipher.final(),
  ]).toString('utf8');
}

describe('CNIC privacy utilities', () => {
  it('encrypts CNIC without storing plaintext', () => {
    const encrypted = encryptCnic(TEST_CNIC, TEST_KEY);

    expect(encrypted).not.toContain(TEST_CNIC);
    expect(encrypted.split(':')).toHaveLength(3);
    expect(decryptCnic(encrypted, TEST_KEY)).toBe(TEST_CNIC);
  });

  it('uses a fresh random IV for every encryption', () => {
    const first = encryptCnic(TEST_CNIC, TEST_KEY);
    const second = encryptCnic(TEST_CNIC, TEST_KEY);

    expect(first).not.toBe(second);
    expect(first.split(':')[0]).not.toBe(second.split(':')[0]);
  });

  it('rejects an invalid encryption key', () => {
    expect(() => encryptCnic(TEST_CNIC, 'invalid-key')).toThrow(
      'Invalid CNIC encryption key configuration',
    );
  });

  it('masks CNIC and reveals only its final digit', () => {
    expect(maskCnic('1')).toBe('*****-*******-1');
  });
});
