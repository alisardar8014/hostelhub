import { createPasswordHasher, validateNewPassword } from '../auth/password.js';
import { createDatabase } from '../db/connection.js';
import { parseEnv } from '../config/env.js';

async function main(): Promise<void> {
  const email = process.env.HOSTELHUB_RESET_EMAIL?.trim().toLowerCase();
  const password = process.env.HOSTELHUB_NEW_PASSWORD;

  if (!email || !password) {
    throw new Error('Reset email or password was not provided.');
  }

  const problem = validateNewPassword(password, email);
  if (problem) throw new Error(`Password rejected: ${problem}`);

  const env = parseEnv(process.env);
  const database = createDatabase(env.MONGODB_URI);

  await database.connect();

  try {
    const users = database.connection.collection('users');
    const sessions = database.connection.collection('sessions');

    const user = await users.findOne({ email, role: 'super_admin' });

    if (!user) {
      throw new Error('No Super Admin account found for that email.');
    }

    if (user.status !== 'active') {
      throw new Error('Super Admin account is not active. No changes made.');
    }

    const passwordHash = await createPasswordHasher().hash(password);
    const now = new Date();
    const mongoSession = await database.connection.startSession();

    try {
      await mongoSession.withTransaction(async () => {
        const result = await users.updateOne(
          { _id: user._id, role: 'super_admin', status: 'active' },
          {
            $set: {
              passwordHash,
              failedLoginCount: 0,
              firstFailedLoginAt: null,
              lockedUntil: null,
            },
            $inc: { tokenVersion: 1 },
          },
          { session: mongoSession },
        );

        if (result.modifiedCount !== 1) {
          throw new Error('Admin account was not updated. No reset confirmed.');
        }

        await sessions.updateMany(
          { userId: user._id, revokedAt: null },
          { $set: { revokedAt: now, revokedReason: 'inactive' } },
          { session: mongoSession },
        );
      });

      process.stdout.write('Super Admin password reset successfully.\n');
      process.stdout.write('Old access tokens and refresh sessions invalidated.\n');
    } finally {
      await mongoSession.endSession();
    }
  } finally {
    await database.disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `Password reset failed: ${error instanceof Error ? error.message : 'unknown error'}\n`,
  );
  process.exitCode = 1;
});
