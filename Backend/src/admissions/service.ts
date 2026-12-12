import { Types } from 'mongoose';
import type { Connection } from 'mongoose';
import type { AdmissionRecord, CreateAdmissionInput, UserRole } from '@hostelhub/contracts';
import { AppError, notFoundError } from '../http/errors.js';
import { runInTransaction } from '../db/transaction.js';
import { createHostelModel } from '../hostels/model.js';
import { createTenantModel, createBranchModel } from '../tenancy/models.js';
import { createRoomModel } from '../rooms/room-model.js';
import { createBedModel } from '../rooms/bed-model.js';
import { createResidentModel } from '../residents/resident-model.js';
import { createAdmissionModel } from './admission-model.js';

export interface AdmissionsPrincipal {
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

function safeRecord(value: Record<string, unknown>): AdmissionRecord {
  const id = (v: unknown): string =>
    v instanceof Types.ObjectId ? v.toHexString() : typeof v === 'string' ? v : '';
  const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : null);

  const status = value.status;
  if (
    status !== 'pending' &&
    status !== 'active' &&
    status !== 'completed' &&
    status !== 'cancelled'
  ) {
    throw new Error('Invalid admission status');
  }

  return {
    _id: id(value._id),
    residentId: id(value.residentId),
    bedId: id(value.bedId),
    status,
    admissionDate: iso(value.admissionDate) ?? '',
    expectedCheckoutDate: iso(value.expectedCheckoutDate),
    checkedInAt: iso(value.checkedInAt),
    checkedOutAt: iso(value.checkedOutAt),
    cancelledAt: iso(value.cancelledAt),
    notes: typeof value.notes === 'string' ? value.notes : null,
    createdAt: iso(value.createdAt) ?? '',
    updatedAt: iso(value.updatedAt) ?? '',
  };
}

function dateFromInput(value: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new AppError('VALIDATION_FAILED', 400, 'Invalid admission date');
  }
  return date;
}

export function createAdmissionsService(connection: Connection) {
  const Tenant = createTenantModel(connection);
  const Branch = createBranchModel(connection);
  const Hostel = createHostelModel(connection);
  const Room = createRoomModel(connection);
  const Bed = createBedModel(connection);
  const Resident = createResidentModel(connection);
  const Admission = createAdmissionModel(connection);

  async function getWorkspace(principal: AdmissionsPrincipal) {
    if (
      !Types.ObjectId.isValid(principal.userId) ||
      !principal.tenantId ||
      !principal.branchId ||
      !Types.ObjectId.isValid(principal.tenantId) ||
      !Types.ObjectId.isValid(principal.branchId)
    ) {
      throw notFoundError('Admissions workspace is unavailable');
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
    if (!tenant) throw notFoundError('Admissions workspace is unavailable');

    const branch = await Branch.findOne({
      _id: branchId,
      tenantId,
      status: 'active',
    })
      .select('_id')
      .lean()
      .exec();
    if (!branch) throw notFoundError('Admissions workspace is unavailable');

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

  async function listAdmissions(principal: AdmissionsPrincipal) {
    const scope = await getWorkspace(principal);
    const items = await Admission.find(scope)
      .sort({ admissionDate: -1, createdAt: -1 })
      .lean()
      .exec();
    return { items: items.map((item) => safeRecord(item as unknown as Record<string, unknown>)) };
  }

  async function getAdmission(principal: AdmissionsPrincipal, admissionId: string) {
    const scope = await getWorkspace(principal);
    const item = await Admission.findOne({
      _id: new Types.ObjectId(admissionId),
      ...scope,
    })
      .lean()
      .exec();
    if (!item) throw notFoundError('Admission not found');
    return safeRecord(item as unknown as Record<string, unknown>);
  }

  async function createAdmission(principal: AdmissionsPrincipal, input: CreateAdmissionInput) {
    const scope = await getWorkspace(principal);
    const residentId = new Types.ObjectId(input.residentId);
    const bedId = new Types.ObjectId(input.bedId);
    const admissionDate = dateFromInput(input.admissionDate);
    const expectedCheckoutDate = input.expectedCheckoutDate
      ? dateFromInput(input.expectedCheckoutDate)
      : null;

    const resident = await Resident.findOne({
      _id: residentId,
      ...scope,
      status: 'active',
    })
      .select('_id')
      .lean()
      .exec();
    if (!resident) throw notFoundError('Active resident not found');

    const bed = await Bed.findOne({
      _id: bedId,
      ...scope,
      status: 'available',
    })
      .select('_id roomId')
      .lean()
      .exec();
    if (!bed) throw conflict('Bed is unavailable or under maintenance');

    const room = await Room.findOne({
      _id: bed.roomId,
      ...scope,
      status: 'active',
    })
      .select('_id')
      .lean()
      .exec();
    if (!room) throw conflict('The bed belongs to an inactive room');

    const [created] = await Admission.create([
      {
        ...scope,
        residentId,
        bedId,
        status: 'pending',
        admissionDate,
        expectedCheckoutDate,
        checkedInAt: null,
        checkedOutAt: null,
        cancelledAt: null,
        notes: input.notes ?? null,
      },
    ]);

    if (!created) throw new Error('Admission creation failed');
    return safeRecord(created.toObject() as unknown as Record<string, unknown>);
  }

  async function checkIn(principal: AdmissionsPrincipal, admissionId: string) {
    const scope = await getWorkspace(principal);
    try {
      return await runInTransaction(connection, async (session) => {
        const admission = await Admission.findOne({
          _id: new Types.ObjectId(admissionId),
          ...scope,
          status: 'pending',
        })
          .session(session)
          .exec();
        if (!admission) throw notFoundError('Pending admission not found');

        const resident = await Resident.findOne({
          _id: admission.residentId,
          ...scope,
          status: 'active',
        })
          .select('_id')
          .session(session)
          .lean()
          .exec();
        if (!resident) throw conflict('The resident is no longer active');

        // Touch the bed inside the transaction so concurrent maintenance changes conflict.
        const bed = await Bed.findOneAndUpdate(
          {
            _id: admission.bedId,
            ...scope,
            status: 'available',
          },
          { $set: { status: 'available' } },
          {
            session,
            returnDocument: 'after',
          },
        )
          .lean()
          .exec();
        if (!bed) throw conflict('Bed is unavailable or under maintenance');

        const room = await Room.findOne({
          _id: bed.roomId,
          ...scope,
          status: 'active',
        })
          .select('_id')
          .session(session)
          .lean()
          .exec();
        if (!room) throw conflict('The bed belongs to an inactive room');

        admission.status = 'active';
        admission.checkedInAt = new Date();
        await admission.save({ session });

        return safeRecord(admission.toObject() as unknown as Record<string, unknown>);
      });
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw conflict('This resident or bed already has an active admission');
      }
      throw error;
    }
  }

  async function checkOut(principal: AdmissionsPrincipal, admissionId: string) {
    const scope = await getWorkspace(principal);
    const item = await Admission.findOneAndUpdate(
      {
        _id: new Types.ObjectId(admissionId),
        ...scope,
        status: 'active',
      },
      {
        $set: { status: 'completed', checkedOutAt: new Date() },
      },
      { returnDocument: 'after', runValidators: true },
    )
      .lean()
      .exec();

    if (!item) throw conflict('Only an active admission can be checked out');
    return safeRecord(item as unknown as Record<string, unknown>);
  }

  async function cancelAdmission(principal: AdmissionsPrincipal, admissionId: string) {
    const scope = await getWorkspace(principal);
    const item = await Admission.findOneAndUpdate(
      {
        _id: new Types.ObjectId(admissionId),
        ...scope,
        status: 'pending',
      },
      {
        $set: { status: 'cancelled', cancelledAt: new Date() },
      },
      { returnDocument: 'after', runValidators: true },
    )
      .lean()
      .exec();

    if (!item) throw conflict('Only a pending admission can be cancelled');
    return safeRecord(item as unknown as Record<string, unknown>);
  }

  return {
    listAdmissions,
    getAdmission,
    createAdmission,
    checkIn,
    checkOut,
    cancelAdmission,
  };
}

export type AdmissionsService = ReturnType<typeof createAdmissionsService>;
