import { createApp } from './app.js';
import { Resend } from 'resend';
import { parseAuthConfig } from './auth/config.js';
import { createAuthModule } from './auth/module.js';
import { createPasswordHasher } from './auth/password.js';
import { createMongoAuthStore } from './auth/mongo-store.js';
import { EnvValidationError, parseEnv } from './config/env.js';
import { createDatabase } from './db/connection.js';
import { createLogger } from './http/logger.js';
import { createHostelModel } from './hostels/model.js';
import { createHostelRepository } from './hostels/repository.js';
import { createHostelService } from './hostels/service.js';
import { createOwnerApprovalService } from './onboarding/owner-approval.js';
import { createOwnerInvitationAcceptanceService } from './onboarding/owner-invitation-acceptance.js';
import { createOwnerDashboardService } from './owner-dashboard/service.js';
import { createTenantModel, createBranchModel } from './tenancy/models.js';
import { createRoomModel } from './rooms/room-model.js';
import { createBedModel } from './rooms/bed-model.js';
import { createOwnerRoomsService } from './rooms/service.js';
import { createResidentModel } from './residents/resident-model.js';
import { createAdmissionModel } from './admissions/admission-model.js';
import { createResidentsService } from './residents/service.js';
import { createAdmissionsService } from './admissions/service.js';
import { createFeeModel } from './fees/fee-model.js';
import { createPaymentModel } from './fees/payment-model.js';
import { createFeesService } from './fees/service.js';
import { createStaffService } from './staff/service.js';
import { createStudentsService } from './students/service.js';

/** Runs a config parser; on an invalid configuration prints the variable NAMES and exits. */
function loadConfig<T>(parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    if (error instanceof EnvValidationError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}

async function main(): Promise<void> {
  const env = loadConfig(() => parseEnv(process.env));
  const authConfig = loadConfig(() => parseAuthConfig(process.env));
  const logger = createLogger(env.LOG_LEVEL);
  const database = createDatabase(env.MONGODB_URI);
  await database.connect();

  const tenantModel = createTenantModel(database.connection);
  const branchModel = createBranchModel(database.connection);
  await Promise.all([tenantModel.init(), branchModel.init()]);

  const hostelModel = createHostelModel(database.connection);
  const roomModel = createRoomModel(database.connection);
  const bedModel = createBedModel(database.connection);
  const residentModel = createResidentModel(database.connection);
  const admissionModel = createAdmissionModel(database.connection);
  const feeModel = createFeeModel(database.connection);
  const paymentModel = createPaymentModel(database.connection);
  await Promise.all([
    hostelModel.init(),
    roomModel.init(),
    bedModel.init(),
    residentModel.init(),
    admissionModel.init(),
    feeModel.init(),
    paymentModel.init(),
  ]);
  const hostelRepository = createHostelRepository(database.connection);
  const hostels = createHostelService(hostelRepository, env.HOSTEL_PII_ENCRYPTION_KEY);
  const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;
  const ownerApproval = createOwnerApprovalService(
    database.connection,
    () => new Date(),
    async ({ to, token, expiresAt }) => {
      if (!resend) return 'not_configured';

      const invitationUrl = new URL('/owner-invitation/accept', env.APP_BASE_URL);
      invitationUrl.searchParams.set('token', token);

      const expiryText = expiresAt.toISOString();

      const { data, error } = await resend.emails.send({
        from: env.RESEND_FROM_EMAIL,
        to: [to],
        subject: 'Your HostelHub owner account invitation',
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto">
            <h2>Welcome to HostelHub</h2>
            <p>Your hostel registration has been approved.</p>
            <p>Use the secure button below to create your owner account.</p>
            <p>
              <a href="${invitationUrl.toString()}"
                 style="display:inline-block;padding:12px 20px;background:#2563eb;color:white;text-decoration:none;border-radius:6px">
                Accept invitation
              </a>
            </p>
            <p>This invitation expires at ${expiryText} (UTC).</p>
            <p>The link can only be used once.</p>
            <p>If you were not expecting this invitation, you can ignore this email.</p>
          </div>
        `,
        text: `Your HostelHub registration has been approved. Accept your owner invitation here: ${invitationUrl.toString()}. This link expires at ${expiryText} (UTC) and can only be used once.`,
      });

      if (error || !data) {
        throw new Error('Resend could not deliver the owner invitation.');
      }

      return 'sent';
    },
  );
  await ownerApproval.initialize();

  const authStore = createMongoAuthStore(database.connection);
  await authStore.initialize();

  // Login and invitation acceptance use the same production-strength Argon2id hasher.
  const hasher = createPasswordHasher();
  const auth = createAuthModule({ store: authStore, config: authConfig, logger, hasher });

  const ownerDashboard = createOwnerDashboardService(database.connection);
  const ownerRooms = createOwnerRoomsService(database.connection);
  const residents = createResidentsService(database.connection, env.HOSTEL_PII_ENCRYPTION_KEY);
  const admissions = createAdmissionsService(database.connection);
  const fees = createFeesService(database.connection, authStore, (error) =>
    logger.error({ error }, 'Resident fee reconciliation failed'),
  );
  const staff = createStaffService({ connection: database.connection, authStore, hasher });
  await staff.initialize();
  const students = createStudentsService({
    connection: database.connection,
    authStore,
    hasher,
  });

  await students.initialize();

  const ownerInvitationAcceptance = createOwnerInvitationAcceptanceService({
    connection: database.connection,
    authStore,
    hasher,
  });
  await ownerInvitationAcceptance.initialize();

  const app = createApp({
    env,
    logger,
    db: database,
    auth,
    hostels,
    ownerApproval,
    ownerInvitationAcceptance,
    ownerDashboard,
    ownerRooms,
    residents,
    admissions,
    fees,
    staff,
    students,
  });
  void fees.reconcileAllResidents().catch((error: unknown) => {
    logger.error({ error }, 'Initial resident fee reconciliation failed');
  });

  const feeReconciliationInterval = setInterval(
    () => {
      void fees.reconcileAllResidents().catch((error: unknown) => {
        logger.error({ error }, 'Scheduled resident fee reconciliation failed');
      });
    },
    5 * 60 * 1000,
  );
  const server = app.listen(env.PORT, env.HOST, () => {
    logger.info({ host: env.HOST, port: env.PORT }, 'HostelHub API listening');
  });

  const shutdown = (signal: string): void => {
    clearInterval(feeReconciliationInterval);
    logger.info({ signal }, 'shutting down');
    server.close(() => {
      void database.disconnect().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error: unknown) => {
  // Print only the error type: messages from drivers can contain connection details.
  process.stderr.write(`Fatal startup error: ${error instanceof Error ? error.name : 'unknown'}\n`);
  process.exit(1);
});
