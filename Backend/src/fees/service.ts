import { Types } from 'mongoose';
import type { Connection } from 'mongoose';
import type {
  CreateFeeInput,
  CreatePaymentInput,
  FeeRecord,
  PaymentRecord,
  UserRole,
} from '@hostelhub/contracts';
import { AppError, notFoundError } from '../http/errors.js';
import { runInTransaction } from '../db/transaction.js';
import { createHostelModel } from '../hostels/model.js';
import { createTenantModel, createBranchModel } from '../tenancy/models.js';
import { createResidentModel } from '../residents/resident-model.js';
import { createFeeModel } from './fee-model.js';
import { createPaymentModel } from './payment-model.js';
import type { AuthStore } from '../auth/store.js';

export interface FeesPrincipal {
  userId: string;
  role: UserRole;
  tenantId: string | null;
  branchId: string | null;
}

function conflict(message: string): AppError {
  return new AppError('CONFLICT', 409, message);
}

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
}

function dateFromInput(value: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new AppError('VALIDATION_FAILED', 400, 'Invalid date');
  }
  return date;
}

function objectId(value: unknown): string {
  return value instanceof Types.ObjectId
    ? value.toHexString()
    : typeof value === 'string'
      ? value
      : '';
}

function iso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : '';
}

function feeStatus(
  cancelledAt: unknown,
  amount: number,
  paid: number,
  dueDate: unknown,
): FeeRecord['status'] {
  if (cancelledAt instanceof Date) return 'cancelled';
  if (paid >= amount) return 'paid';
  if (paid > 0) return 'partially_paid';
  if (
    dueDate instanceof Date &&
    dueDate.toISOString().slice(0, 10) < new Date().toISOString().slice(0, 10)
  ) {
    return 'overdue';
  }
  return 'unpaid';
}

const FEE_GRACE_PERIOD_MS = 7 * 24 * 60 * 60 * 1000;

export function createFeesService(
  connection: Connection,
  authStore: AuthStore,
  onReconciliationError: (error: unknown) => void = () => undefined,
) {
  const Tenant = createTenantModel(connection);
  const Branch = createBranchModel(connection);
  const Hostel = createHostelModel(connection);
  const Resident = createResidentModel(connection);
  const Fee = createFeeModel(connection);
  const Payment = createPaymentModel(connection);
  async function reconcileResidentFees(residentId: Types.ObjectId, now: Date): Promise<void> {
    const resident = await Resident.findOne({
      _id: residentId,
    })
      .select('_id userId')
      .lean()
      .exec();

    if (!resident?.userId) return;

    const user = await authStore.findUserById(resident.userId.toString());

    if (!user || user.role !== 'student') return;

    const fees = await Fee.find({
      residentId: resident._id,
      cancelledAt: null,
    })
      .select('amountPaisa paidAmountPaisa dueDate')
      .lean()
      .exec();

    let totalOutstanding = 0;
    let graceExpiredOutstanding = false;

    for (const fee of fees) {
      const balance = Math.max(0, Number(fee.amountPaisa) - Number(fee.paidAmountPaisa));

      totalOutstanding += balance;

      if (
        balance > 0 &&
        fee.dueDate instanceof Date &&
        fee.dueDate.getTime() + FEE_GRACE_PERIOD_MS <= now.getTime()
      ) {
        graceExpiredOutstanding = true;
      }
    }

    // Reactivate only accounts previously suspended by fee enforcement.
    if (totalOutstanding === 0) {
      if (user.status === 'disabled' && user.feeSuspendedAt !== null) {
        await authStore.reactivateStudentAfterFees(user.id);
      }

      return;
    }

    // Do not touch manually disabled accounts.
    if (graceExpiredOutstanding && user.status === 'active') {
      await authStore.suspendStudentForFees(user.id, now);
    }
  }

  async function safelyReconcileResident(
    residentId: Types.ObjectId,
    now = new Date(),
  ): Promise<void> {
    try {
      await reconcileResidentFees(residentId, now);
    } catch (error) {
      onReconciliationError(error);
    }
  }

  async function reconcileAllResidents(now = new Date()): Promise<void> {
    const residents = await Resident.find({
      userId: { $type: 'objectId' },
    })
      .select('_id')
      .lean()
      .exec();

    for (const resident of residents) {
      await safelyReconcileResident(resident._id, now);
    }
  }

  async function getWorkspace(principal: FeesPrincipal) {
    if (
      !Types.ObjectId.isValid(principal.userId) ||
      !principal.tenantId ||
      !principal.branchId ||
      !Types.ObjectId.isValid(principal.tenantId) ||
      !Types.ObjectId.isValid(principal.branchId)
    ) {
      throw notFoundError('Fees workspace is unavailable');
    }

    const tenantId = new Types.ObjectId(principal.tenantId);
    const branchId = new Types.ObjectId(principal.branchId);

    const tenant = await Tenant.findOne({
      _id: tenantId,
      status: { $in: ['trial', 'active'] },
    })
      .select('_id')
      .lean()
      .exec();

    if (!tenant) throw notFoundError('Fees workspace is unavailable');

    const branch = await Branch.findOne({
      _id: branchId,
      tenantId,
      status: 'active',
    })
      .select('_id')
      .lean()
      .exec();

    if (!branch) throw notFoundError('Fees workspace is unavailable');

    const hostelQuery: Record<string, unknown> = {
      tenantId,
      branchId,
      status: 'active',
    };
    if (principal.role === 'owner') {
      hostelQuery['ownerUserId'] = new Types.ObjectId(principal.userId);
    }

    const hostel = await Hostel.findOne(hostelQuery).select('_id').lean().exec();
    if (!hostel) throw notFoundError('Active hostel workspace is unavailable');

    return { tenantId, branchId, hostelId: hostel._id };
  }

  async function toFeeRecord(value: Record<string, unknown>): Promise<FeeRecord> {
    const resident = await Resident.findOne({
      _id: new Types.ObjectId(String(value.residentId)),
      tenantId: new Types.ObjectId(String(value.tenantId)),
      branchId: new Types.ObjectId(String(value.branchId)),
      hostelId: new Types.ObjectId(String(value.hostelId)),
    })
      .select('fullName')
      .exec();

    if (!resident) throw notFoundError('Fee resident not found');

    const amount = Number(value.amountPaisa);
    const paid = Number(value.paidAmountPaisa);

    return {
      _id: objectId(value._id),
      residentId: objectId(value.residentId),
      residentName: resident.fullName,
      feeType: value.feeType as FeeRecord['feeType'],
      title: String(value.title),
      billingPeriod: String(value.billingPeriod),
      amountPaisa: amount,
      paidAmountPaisa: paid,
      balancePaisa: Math.max(0, amount - paid),
      status: feeStatus(value.cancelledAt, amount, paid, value.dueDate),
      dueDate: iso(value.dueDate).slice(0, 10),
      notes: typeof value.notes === 'string' ? value.notes : null,
      createdAt: iso(value.createdAt),
      updatedAt: iso(value.updatedAt),
    };
  }

  function toPaymentRecord(value: Record<string, unknown>): PaymentRecord {
    return {
      _id: objectId(value._id),
      feeId: objectId(value.feeId),
      amountPaisa: Number(value.amountPaisa),
      paymentDate: iso(value.paymentDate),
      method: value.method as PaymentRecord['method'],
      reference: typeof value.reference === 'string' ? value.reference : null,
      notes: typeof value.notes === 'string' ? value.notes : null,
      createdAt: iso(value.createdAt),
    };
  }

  async function listFees(principal: FeesPrincipal) {
    const scope = await getWorkspace(principal);
    const items = await Fee.find(scope).sort({ dueDate: 1, createdAt: -1 }).lean().exec();
    return {
      items: await Promise.all(
        items.map((item) => toFeeRecord(item as unknown as Record<string, unknown>)),
      ),
    };
  }

  async function getFee(principal: FeesPrincipal, feeId: string) {
    const scope = await getWorkspace(principal);
    const item = await Fee.findOne({
      _id: new Types.ObjectId(feeId),
      ...scope,
    })
      .lean()
      .exec();

    if (!item) throw notFoundError('Fee not found');
    return toFeeRecord(item as unknown as Record<string, unknown>);
  }

  async function createFee(principal: FeesPrincipal, input: CreateFeeInput) {
    const scope = await getWorkspace(principal);
    const residentId = new Types.ObjectId(input.residentId);

    const resident = await Resident.findOne({
      _id: residentId,
      ...scope,
      status: 'active',
    })
      .select('_id')
      .lean()
      .exec();

    if (!resident) throw notFoundError('Active resident not found');

    try {
      const [created] = await Fee.create([
        {
          ...scope,
          residentId,
          feeType: input.feeType,
          title: input.title,
          billingPeriod: input.billingPeriod,
          amountPaisa: input.amountPaisa,
          paidAmountPaisa: 0,
          dueDate: dateFromInput(input.dueDate),
          notes: input.notes ?? null,
          cancelledAt: null,
        },
      ]);

      if (!created) throw new Error('Fee creation failed');

      await safelyReconcileResident(residentId);

      return getFee(principal, created._id.toString());
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw conflict(
          'A monthly rent invoice already exists for this resident and billing period',
        );
      }
      throw error;
    }
  }

  async function listPayments(principal: FeesPrincipal, feeId: string) {
    const scope = await getWorkspace(principal);
    const fee = await Fee.findOne({
      _id: new Types.ObjectId(feeId),
      ...scope,
    })
      .select('_id')
      .lean()
      .exec();

    if (!fee) throw notFoundError('Fee not found');

    const items = await Payment.find({
      ...scope,
      feeId: fee._id,
    })
      .sort({ paymentDate: -1, createdAt: -1 })
      .lean()
      .exec();

    return {
      items: items.map((item) => toPaymentRecord(item as unknown as Record<string, unknown>)),
    };
  }

  async function recordPayment(principal: FeesPrincipal, feeId: string, input: CreatePaymentInput) {
    const scope = await getWorkspace(principal);
    const id = new Types.ObjectId(feeId);

    const payment = await runInTransaction(connection, async (session) => {
      const fee = await Fee.findOneAndUpdate(
        {
          _id: id,
          ...scope,
          cancelledAt: null,
          $expr: {
            $lte: [{ $add: ['$paidAmountPaisa', input.amountPaisa] }, '$amountPaisa'],
          },
        },
        { $inc: { paidAmountPaisa: input.amountPaisa } },
        { session, returnDocument: 'after', runValidators: true },
      )
        .lean()
        .exec();

      if (!fee) {
        const existing = await Fee.findOne({ _id: id, ...scope })
          .session(session)
          .lean()
          .exec();

        if (!existing) throw notFoundError('Fee not found');
        if (existing.cancelledAt) {
          throw conflict('Cancelled fees cannot receive payments');
        }

        throw conflict('Payment exceeds the outstanding balance');
      }

      const [created] = await Payment.create(
        [
          {
            ...scope,
            feeId: id,
            residentId: fee.residentId,
            amountPaisa: input.amountPaisa,
            paymentDate: dateFromInput(input.paymentDate),
            method: input.method,
            reference: input.reference ?? null,
            notes: input.notes ?? null,
            createdBy: principal.userId,
          },
        ],
        { session },
      );

      if (!created) throw new Error('Payment creation failed');

      return {
        payment: toPaymentRecord(created.toObject() as unknown as Record<string, unknown>),
        residentId: fee.residentId,
      };
    });

    // The payment transaction has committed before reconciliation starts.
    await safelyReconcileResident(payment.residentId);

    return payment.payment;
  }

  async function cancelFee(principal: FeesPrincipal, feeId: string) {
    const scope = await getWorkspace(principal);
    const item = await Fee.findOneAndUpdate(
      {
        _id: new Types.ObjectId(feeId),
        ...scope,
        paidAmountPaisa: 0,
        cancelledAt: null,
      },
      { $set: { cancelledAt: new Date() } },
      { returnDocument: 'after', runValidators: true },
    )
      .lean()
      .exec();

    if (!item) throw conflict('Only unpaid fees can be cancelled');

    await safelyReconcileResident(item.residentId);

    return toFeeRecord(item as unknown as Record<string, unknown>);
  }

  return {
    listFees,
    getFee,
    createFee,
    listPayments,
    recordPayment,
    cancelFee,
    reconcileAllResidents,
  };
}

export type FeesService = ReturnType<typeof createFeesService>;
