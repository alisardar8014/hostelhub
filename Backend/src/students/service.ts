import { Types } from 'mongoose';
import type { ClientSession, Connection } from 'mongoose';
import type {
  AcceptStudentInvitationRequest,
  AcceptStudentInvitationResponse,
  CreateStudentInvitationResponse,
  FeeRecord,
  PaymentRecord,
} from '@hostelhub/contracts';
import { createResidentModel } from '../residents/resident-model.js';
import { createHostelModel } from '../hostels/model.js';
import { createRoomModel } from '../rooms/room-model.js';
import { createBedModel } from '../rooms/bed-model.js';
import { createAdmissionModel } from '../admissions/admission-model.js';
import { createFeeModel } from '../fees/fee-model.js';
import { createPaymentModel } from '../fees/payment-model.js';
import type { FeeDocument } from '../fees/fee-model.js';
import type { PaymentDocument } from '../fees/payment-model.js';
import { runInTransaction } from '../db/transaction.js';
import { createMongoAuthStore } from '../auth/mongo-store.js';
import type { MongoAuthStore } from '../auth/mongo-store.js';
import { createPasswordHasher } from '../auth/password.js';
import type { PasswordHasher } from '../auth/password.js';
import { validateNewPassword } from '../auth/password.js';
import type { AuthenticatedPrincipal } from '../auth/service.js';
import {
  createStudentInvitationStores,
  generateStudentInvitationToken,
  hashStudentInvitationToken,
  STUDENT_INVITATION_TTL_MS,
} from './models.js';

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

export class StudentsAccessDeniedError extends Error {
  constructor() {
    super('You do not have access to this hostel');
    this.name = 'StudentsAccessDeniedError';
  }
}

export class StudentInvitationInvalidError extends Error {
  constructor() {
    super('This invitation is invalid, expired, or no longer available');
    this.name = 'StudentInvitationInvalidError';
  }
}

export class StudentsConflictError extends Error {
  constructor(message = 'A student account already exists or the resident is already linked') {
    super(message);
    this.name = 'StudentsConflictError';
  }
}

export class StudentsPasswordError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StudentsPasswordError';
  }
}

export interface StudentsServiceOptions {
  connection: Connection;
  authStore?: MongoAuthStore;
  hasher?: PasswordHasher;
  clock?: () => Date;
}

export interface StudentsService {
  initialize(): Promise<void>;

  createInvitation(
    principal: AuthenticatedPrincipal,
    residentId: string,
  ): Promise<CreateStudentInvitationResponse>;

  acceptInvitation(input: AcceptStudentInvitationRequest): Promise<AcceptStudentInvitationResponse>;

  getDashboard(principal: AuthenticatedPrincipal): Promise<unknown>;

  listMyFees(principal: AuthenticatedPrincipal): Promise<{ items: FeeRecord[] }>;

  listMyPayments(principal: AuthenticatedPrincipal): Promise<{ items: PaymentRecord[] }>;
}

export function createStudentsService(options: StudentsServiceOptions): StudentsService {
  const { connection } = options;
  const clock = options.clock ?? (() => new Date());

  const Resident = createResidentModel(connection);
  const Hostel = createHostelModel(connection);
  const Room = createRoomModel(connection);
  const Bed = createBedModel(connection);
  const Admission = createAdmissionModel(connection);
  const Fee = createFeeModel(connection);
  const Payment = createPaymentModel(connection);

  const authStore = options.authStore ?? createMongoAuthStore(connection);
  const hasher = options.hasher ?? createPasswordHasher();
  const invitations = createStudentInvitationStores(connection);

  async function initialize(): Promise<void> {
    await invitations.initialize();
  }

  function objectId(value: string): Types.ObjectId {
    if (!OBJECT_ID_PATTERN.test(value)) {
      throw new StudentInvitationInvalidError();
    }

    return new Types.ObjectId(value);
  }

  function normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  async function authorizeHostel(
    principal: AuthenticatedPrincipal,
    session?: ClientSession,
  ): Promise<{
    tenantId: Types.ObjectId;
    branchId: Types.ObjectId;
    hostelId: Types.ObjectId;
  }> {
    if (
      (principal.role !== 'owner' && principal.role !== 'staff') ||
      principal.tenantId === null ||
      principal.branchId === null ||
      !OBJECT_ID_PATTERN.test(principal.tenantId) ||
      !OBJECT_ID_PATTERN.test(principal.branchId) ||
      !OBJECT_ID_PATTERN.test(principal.userId)
    ) {
      throw new StudentsAccessDeniedError();
    }

    const tenantId = new Types.ObjectId(principal.tenantId);
    const branchId = new Types.ObjectId(principal.branchId);

    const tenant = await connection.collection('tenants').findOne({ _id: tenantId }, { session });

    const branch = await connection
      .collection('branches')
      .findOne({ _id: branchId, tenantId }, { session });

    if (
      tenant === null ||
      (tenant.status !== 'trial' && tenant.status !== 'active') ||
      branch === null ||
      branch.status !== 'active'
    ) {
      throw new StudentsAccessDeniedError();
    }

    let hostelFilter: Record<string, unknown> = {
      tenantId,
      branchId,
      status: 'active',
    };

    if (principal.role === 'owner') {
      hostelFilter = {
        ...hostelFilter,
        ownerUserId: new Types.ObjectId(principal.userId),
      };
    } else {
      const profile = await connection.collection('staff_profiles').findOne(
        {
          userId: new Types.ObjectId(principal.userId),
          tenantId,
          branchId,
          status: 'active',
        },
        { session },
      );

      if (profile === null || profile.hostelId === undefined) {
        throw new StudentsAccessDeniedError();
      }

      hostelFilter = {
        ...hostelFilter,
        _id: profile.hostelId,
      };
    }

    const hostel = await Hostel.findOne(hostelFilter).session(session ?? null);

    if (hostel === null) {
      throw new StudentsAccessDeniedError();
    }

    return {
      tenantId,
      branchId,
      hostelId: new Types.ObjectId(hostel._id.toString()),
    };
  }

  async function createInvitation(
    principal: AuthenticatedPrincipal,
    residentId: string,
  ): Promise<CreateStudentInvitationResponse> {
    const residentObjectId = objectId(residentId);
    const now = clock();
    const token = generateStudentInvitationToken();
    const tokenHash = hashStudentInvitationToken(token);

    return runInTransaction(connection, async (session) => {
      const scope = await authorizeHostel(principal, session);

      const resident = await Resident.findOne({
        _id: residentObjectId,
        tenantId: scope.tenantId,
        branchId: scope.branchId,
        hostelId: scope.hostelId,
        status: 'active',
        userId: null,
      }).session(session);

      if (resident === null) {
        throw new StudentsConflictError(
          'Resident not found, inactive, or already linked to an account',
        );
      }

      if (resident.email === null || resident.email.trim() === '') {
        throw new StudentsConflictError(
          'A valid email address is required before inviting this resident',
        );
      }

      const email = normalizeEmail(resident.email);

      if (await authStore.findUserByEmail(email)) {
        throw new StudentsConflictError('An account with this email address already exists');
      }

      await invitations.revokeUnusedInvitations(residentObjectId, now, session);

      const expiresAt = new Date(now.getTime() + STUDENT_INVITATION_TTL_MS);

      const invitation = await invitations.createInvitation(
        {
          residentId: residentObjectId,
          hostelId: scope.hostelId,
          tenantId: scope.tenantId,
          branchId: scope.branchId,
          email,
          tokenHash,
          expiresAt,
          createdBy: new Types.ObjectId(principal.userId),
        },
        session,
      );

      return {
        invitationId: invitation._id.toString(),
        email,
        expiresAt,
        token,
      };
    });
  }

  async function acceptInvitation(
    input: AcceptStudentInvitationRequest,
  ): Promise<AcceptStudentInvitationResponse> {
    const now = clock();

    let tokenHash: string;

    try {
      tokenHash = hashStudentInvitationToken(input.token);
    } catch {
      throw new StudentInvitationInvalidError();
    }

    return runInTransaction(connection, async (session) => {
      const invitation = await invitations.consumeInvitation(tokenHash, now, session);

      if (invitation === null) {
        throw new StudentInvitationInvalidError();
      }

      const tenant = await connection
        .collection('tenants')
        .findOne({ _id: invitation.tenantId }, { session });

      const branch = await connection.collection('branches').findOne(
        {
          _id: invitation.branchId,
          tenantId: invitation.tenantId,
        },
        { session },
      );

      if (
        tenant === null ||
        (tenant.status !== 'trial' && tenant.status !== 'active') ||
        branch === null ||
        branch.status !== 'active'
      ) {
        throw new StudentInvitationInvalidError();
      }

      const hostel = await Hostel.findOne({
        _id: invitation.hostelId,
        tenantId: invitation.tenantId,
        branchId: invitation.branchId,
        status: 'active',
      }).session(session);

      if (hostel === null) {
        throw new StudentInvitationInvalidError();
      }

      const resident = await Resident.findOne({
        _id: invitation.residentId,
        hostelId: invitation.hostelId,
        tenantId: invitation.tenantId,
        branchId: invitation.branchId,
        status: 'active',
        userId: null,
      }).session(session);

      if (
        resident === null ||
        resident.email === null ||
        normalizeEmail(resident.email) !== normalizeEmail(invitation.email)
      ) {
        throw new StudentInvitationInvalidError();
      }

      const email = normalizeEmail(invitation.email);
      const passwordError = validateNewPassword(input.password, email);

      if (passwordError !== null) {
        throw new StudentsPasswordError(`Password ${passwordError}`);
      }

      if (await authStore.findUserByEmail(email)) {
        throw new StudentsConflictError('An account with this email address already exists');
      }

      const passwordHash = await hasher.hash(input.password);

      const user = await authStore.createUserInSession(
        {
          email,
          passwordHash,
          role: 'student',
          phone: resident.phone,
          tenantId: invitation.tenantId.toString(),
          branchId: invitation.branchId.toString(),
          branchIds: [invitation.branchId.toString()],
          permissions: [],
        },
        session,
      );

      const linkResult = await Resident.updateOne(
        {
          _id: invitation.residentId,
          tenantId: invitation.tenantId,
          branchId: invitation.branchId,
          hostelId: invitation.hostelId,
          status: 'active',
          userId: null,
        },
        {
          $set: { userId: new Types.ObjectId(user.id) },
        },
        { session },
      );

      if (linkResult.modifiedCount !== 1) {
        throw new StudentsConflictError('This resident has already been linked to another account');
      }

      return {
        accepted: true,
        email,
        userId: user.id,
      };
    });
  }

  async function getStudentContext(principal: AuthenticatedPrincipal) {
    if (
      principal.role !== 'student' ||
      principal.tenantId === null ||
      principal.branchId === null ||
      !OBJECT_ID_PATTERN.test(principal.userId) ||
      !OBJECT_ID_PATTERN.test(principal.tenantId) ||
      !OBJECT_ID_PATTERN.test(principal.branchId)
    ) {
      throw new StudentsAccessDeniedError();
    }

    const tenantId = new Types.ObjectId(principal.tenantId);
    const branchId = new Types.ObjectId(principal.branchId);
    const userId = new Types.ObjectId(principal.userId);

    const tenant = await connection.collection('tenants').findOne({
      _id: tenantId,
      status: { $in: ['trial', 'active'] },
    });

    const branch = await connection.collection('branches').findOne({
      _id: branchId,
      tenantId,
      status: 'active',
    });

    if (tenant === null || branch === null) {
      throw new StudentsAccessDeniedError();
    }

    const resident = await Resident.findOne({
      userId,
      tenantId,
      branchId,
      status: 'active',
    });

    if (resident === null) {
      throw new StudentsAccessDeniedError();
    }

    const hostel = await Hostel.findOne({
      _id: resident.hostelId,
      tenantId,
      branchId,
      status: 'active',
    });

    if (hostel === null) {
      throw new StudentsAccessDeniedError();
    }

    return {
      resident,
      hostel,
      scope: {
        tenantId,
        branchId,
        hostelId: resident.hostelId,
        residentId: resident._id,
      },
    };
  }

  function toStudentFeeRecord(
    fee: FeeDocument & { _id: Types.ObjectId },
    residentName: string,
  ): FeeRecord {
    const paidAmountPaisa = Math.min(fee.amountPaisa, fee.paidAmountPaisa);
    const balancePaisa = Math.max(0, fee.amountPaisa - paidAmountPaisa);

    let status: FeeRecord['status'];

    if (fee.cancelledAt !== null) {
      status = 'cancelled';
    } else if (balancePaisa === 0) {
      status = 'paid';
    } else if (paidAmountPaisa > 0) {
      status = 'partially_paid';
    } else if (fee.dueDate.toISOString().slice(0, 10) < clock().toISOString().slice(0, 10)) {
      status = 'overdue';
    } else {
      status = 'unpaid';
    }

    return {
      _id: fee._id.toString(),
      residentId: fee.residentId.toString(),
      residentName,
      feeType: fee.feeType,
      title: fee.title,
      billingPeriod: fee.billingPeriod,
      amountPaisa: fee.amountPaisa,
      paidAmountPaisa,
      balancePaisa,
      status,
      dueDate: fee.dueDate.toISOString(),
      notes: fee.notes,
      createdAt: fee.createdAt.toISOString(),
      updatedAt: fee.updatedAt.toISOString(),
    };
  }

  function toStudentPaymentRecord(
    payment: PaymentDocument & { _id: Types.ObjectId },
  ): PaymentRecord {
    return {
      _id: payment._id.toString(),
      feeId: payment.feeId.toString(),
      amountPaisa: payment.amountPaisa,
      paymentDate: payment.paymentDate.toISOString(),
      method: payment.method,
      reference: payment.reference,
      notes: payment.notes,
      createdAt: payment.createdAt.toISOString(),
    };
  }

  async function getDashboard(principal: AuthenticatedPrincipal) {
    const { resident, hostel, scope } = await getStudentContext(principal);

    const admission = await Admission.findOne({
      ...scope,
      status: 'active',
    })
      .sort({ checkedInAt: -1 })
      .exec();

    let stay = null;

    if (admission !== null) {
      const bed = await Bed.findOne({
        _id: admission.bedId,
        tenantId: scope.tenantId,
        branchId: scope.branchId,
        hostelId: scope.hostelId,
      });

      if (bed !== null) {
        const room = await Room.findOne({
          _id: bed.roomId,
          tenantId: scope.tenantId,
          branchId: scope.branchId,
          hostelId: scope.hostelId,
        });

        if (room !== null) {
          stay = {
            roomNumber: room.roomNumber,
            bedNumber: bed.bedNumber,
            floor: room.floor,
            admissionDate: admission.admissionDate.toISOString(),
            expectedCheckoutDate: admission.expectedCheckoutDate?.toISOString() ?? null,
          };
        }
      }
    }

    const fees = await Fee.find({
      ...scope,
      cancelledAt: null,
    }).exec();

    let totalFeesPaisa = 0;
    let totalPaidPaisa = 0;
    let outstandingPaisa = 0;
    let unpaidCount = 0;

    for (const fee of fees) {
      const paid = Math.min(fee.amountPaisa, fee.paidAmountPaisa);
      const balance = Math.max(0, fee.amountPaisa - paid);

      totalFeesPaisa += fee.amountPaisa;
      totalPaidPaisa += paid;
      outstandingPaisa += balance;

      if (balance > 0) {
        unpaidCount += 1;
      }
    }

    return {
      profile: {
        residentId: resident._id.toString(),
        fullName: resident.fullName,
        fatherName: resident.fatherName,
        phone: resident.phone,
        email: resident.email,
        whatsapp: resident.whatsapp,
        status: resident.status,
        hostelName: hostel.name,
      },
      stay,
      feeSummary: {
        totalFeesPaisa,
        totalPaidPaisa,
        outstandingPaisa,
        unpaidCount,
      },
    };
  }

  async function listMyFees(principal: AuthenticatedPrincipal): Promise<{ items: FeeRecord[] }> {
    const { resident, scope } = await getStudentContext(principal);

    const fees = await Fee.find(scope).sort({ dueDate: 1, createdAt: -1 }).exec();

    return {
      items: fees.map((fee) => toStudentFeeRecord(fee, resident.fullName)),
    };
  }

  async function listMyPayments(
    principal: AuthenticatedPrincipal,
  ): Promise<{ items: PaymentRecord[] }> {
    const { scope } = await getStudentContext(principal);

    const payments = await Payment.find(scope).sort({ paymentDate: -1, createdAt: -1 }).exec();

    return {
      items: payments.map(toStudentPaymentRecord),
    };
  }

  return {
    initialize,
    createInvitation,
    acceptInvitation,
    getDashboard,
    listMyFees,
    listMyPayments,
  };
}
