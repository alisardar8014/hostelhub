import { createCipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

export function encryptCnic(cnic: string, keyHex: string): string {
  const key = Buffer.from(keyHex, 'hex');

  if (key.length !== 32) {
    throw new Error('Invalid CNIC encryption key configuration');
  }

  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(cnic, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [iv.toString('hex'), tag.toString('hex'), encrypted.toString('hex')].join(':');
}

export function maskCnic(lastDigit: string): string {
  return `*****-*******-${lastDigit}`;
}
