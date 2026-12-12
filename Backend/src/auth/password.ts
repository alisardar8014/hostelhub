import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@hostelhub/contracts';

export interface Argon2Settings {
  /** Memory cost in KiB. */
  memoryKiB: number;
  /** Number of passes (time cost). */
  passes: number;
  parallelism: number;
}

/**
 * Starting point of 19 MiB / 2 passes / 1 lane (OWASP's minimum for Argon2id). Benchmark on the
 * real server and raise it if the hash takes well under ~100 ms.
 */
export const DEFAULT_ARGON2_SETTINGS: Argon2Settings = {
  memoryKiB: 19_456,
  passes: 2,
  parallelism: 1,
};

const TAG_LENGTH = 32;
const SALT_LENGTH = 16;
// Bounds applied to parameters read back from a stored hash.
const MAX_MEMORY_KIB = 262_144;
const MAX_PASSES = 10;
const MAX_PARALLELISM = 8;

const PHC_PATTERN =
  /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

type Argon2Parameters = Parameters<typeof argon2>[1];

function derive(parameters: Argon2Parameters): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2('argon2id', parameters, (error, derivedKey) => {
      if (error !== null) {
        reject(error);
        return;
      }
      resolve(derivedKey);
    });
  });
}

const encodeBase64 = (buffer: Buffer): string => buffer.toString('base64').replace(/=+$/, '');

interface ParsedHash {
  settings: Argon2Settings;
  salt: Buffer;
  hash: Buffer;
}

function parseEncodedHash(encoded: string): ParsedHash | null {
  const match = PHC_PATTERN.exec(encoded);
  if (match === null) return null;
  const [, memory, passes, parallelism, salt, hash] = match;
  if (
    memory === undefined ||
    passes === undefined ||
    parallelism === undefined ||
    salt === undefined ||
    hash === undefined
  ) {
    return null;
  }
  const settings: Argon2Settings = {
    memoryKiB: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
  };
  if (
    settings.memoryKiB < 8 ||
    settings.memoryKiB > MAX_MEMORY_KIB ||
    settings.passes < 1 ||
    settings.passes > MAX_PASSES ||
    settings.parallelism < 1 ||
    settings.parallelism > MAX_PARALLELISM
  ) {
    return null;
  }
  return {
    settings,
    salt: Buffer.from(salt, 'base64'),
    hash: Buffer.from(hash, 'base64'),
  };
}

export interface PasswordHasher {
  /** Returns a self-describing `$argon2id$...` string with a fresh random salt. */
  hash(password: string): Promise<string>;
  /** Constant-time comparison. Returns false (never throws) for a malformed stored hash. */
  verify(password: string, encodedHash: string): Promise<boolean>;
  /**
   * Does the same work as verify() against a throw-away hash and always returns false. Used for
   * unknown accounts so that response time does not reveal whether an account exists.
   */
  verifyDummy(password: string): Promise<boolean>;
}

export function createPasswordHasher(
  settings: Argon2Settings = DEFAULT_ARGON2_SETTINGS,
): PasswordHasher {
  let dummyHash: Promise<string> | undefined;

  const hash = async (password: string): Promise<string> => {
    const salt = randomBytes(SALT_LENGTH);
    const derived = await derive({
      message: Buffer.from(password, 'utf8'),
      nonce: salt,
      parallelism: settings.parallelism,
      tagLength: TAG_LENGTH,
      memory: settings.memoryKiB,
      passes: settings.passes,
    });
    return (
      `$argon2id$v=19$m=${settings.memoryKiB},t=${settings.passes},p=${settings.parallelism}` +
      `$${encodeBase64(salt)}$${encodeBase64(derived)}`
    );
  };

  const verify = async (password: string, encodedHash: string): Promise<boolean> => {
    const parsed = parseEncodedHash(encodedHash);
    if (parsed === null) return false;
    const derived = await derive({
      message: Buffer.from(password, 'utf8'),
      nonce: parsed.salt,
      parallelism: parsed.settings.parallelism,
      tagLength: parsed.hash.length,
      memory: parsed.settings.memoryKiB,
      passes: parsed.settings.passes,
    });
    return derived.length === parsed.hash.length && timingSafeEqual(derived, parsed.hash);
  };

  const verifyDummy = async (password: string): Promise<boolean> => {
    dummyHash ??= hash(randomBytes(16).toString('hex'));
    await verify(password, await dummyHash);
    return false;
  };

  return { hash, verify, verifyDummy };
}

/** Policy for NEW passwords. Returns a message describing the problem, or null if acceptable. */
export function validateNewPassword(password: string, email: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `must be at least ${PASSWORD_MIN_LENGTH} characters`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `must be at most ${PASSWORD_MAX_LENGTH} characters`;
  }
  if (password.toLowerCase() === email.toLowerCase()) {
    return 'must not be the same as the email address';
  }
  return null;
}
