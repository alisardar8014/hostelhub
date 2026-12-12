import { Types } from 'mongoose';
import type { Connection } from 'mongoose';
import type {
  CreateResidentInput,
  ResidentRecord,
  UpdateResidentInput,
  UserRole,
} from '@hostelhub/contracts';
import { encryptCnic, maskCnic } from '../hostels/pii.js';
import { notFoundError } from '../http/errors.js';
import { createHostelModel } from '../hostels/model.js';
import { createTenantModel, createBranchModel } from '../tenancy/models.js';
import { createResidentModel } from './resident-model.js';

export interface ResidentPrincipal {
  userId: string;
  role: UserRole;
  tenantId: string | null;
  branchId: string | null;
}

function objectId(value: unknown): string {
  if (value instanceof Types.ObjectId) return value.toHexString();
  return typeof value === 'string' ? value : '';
}

function iso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : '';
}

function safeRecord(value: Record<string, unknown>): ResidentRecord {
  const status = value.status;
  if (status !== 'active' && status !== 'inactive' && status !== 'archived') {
    throw new Error('Invalid resident status');
  }

  const gender = value.gender;
  const safeGender =
    gender === 'male' || gender === 'female' || gender === 'other' || gender === 'prefer_not_to_say'
      ? gender
      : null;

  const lastDigit = typeof value.identityLastDigit === 'string' ? value.identityLastDigit : null;

  const dateOfBirth =
    value.dateOfBirth instanceof Date ? value.dateOfBirth.toISOString().slice(0, 10) : null;

  return {
    _id: objectId(value._id),
    fullName: typeof value.fullName === 'string' ? value.fullName : '',
    fatherName: typeof value.fatherName === 'string' ? value.fatherName : '',
    phone: typeof value.phone === 'string' ? value.phone : '',
    email: typeof value.email === 'string' ? value.email : null,
    whatsapp: typeof value.whatsapp === 'string' ? value.whatsapp : null,
    dateOfBirth,
    gender: safeGender,
    identityMasked: lastDigit === null ? null : maskCnic(lastDigit),
    guardianName: typeof value.guardianName === 'string' ? value.guardianName : null,
    guardianPhone: typeof value.guardianPhone === 'string' ? value.guardianPhone : null,
    address: typeof value.address === 'string' ? value.address : null,
    status,
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function createResidentsService(connection: Connection, encryptionKey: string) {
  const Tenant = createTenantModel(connection);
  const Branch = createBranchModel(connection);
  const Hostel = createHostelModel(connection);
  const Resident = createResidentModel(connection);

  async function getWorkspace(principal: ResidentPrincipal) {
    if (
      !Types.ObjectId.isValid(principal.userId) ||
      !principal.tenantId ||
      !principal.branchId ||
      !Types.ObjectId.isValid(principal.tenantId) ||
      !Types.ObjectId.isValid(principal.branchId)
    ) {
      throw notFoundError('Resident workspace is unavailable');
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

    if (!tenant) throw notFoundError('Resident workspace is unavailable');

    const branch = await Branch.findOne({
      _id: branchId,
      tenantId,
      status: 'active',
    })
      .select('_id')
      .lean()
      .exec();

    if (!branch) throw notFoundError('Resident workspace is unavailable');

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

  function identityFields(identityNumber: string | null | undefined) {
    if (!identityNumber) {
      return { identityEncrypted: null, identityLastDigit: null };
    }

    return {
      identityEncrypted: encryptCnic(identityNumber, encryptionKey),
      identityLastDigit: identityNumber.slice(-1),
    };
  }

  async function listResidents(principal: ResidentPrincipal) {
    const scope = await getWorkspace(principal);
    const items = await Resident.find(scope)
      .select('+identityLastDigit')
      .sort({ createdAt: -1, _id: -1 })
      .lean()
      .exec();

    return {
      items: items.map((item) => safeRecord(item as unknown as Record<string, unknown>)),
    };
  }

  async function getResident(principal: ResidentPrincipal, residentId: string) {
    const scope = await getWorkspace(principal);
    const resident = await Resident.findOne({
      _id: new Types.ObjectId(residentId),
      ...scope,
    })
      .select('+identityLastDigit')
      .lean()
      .exec();

    if (!resident) throw notFoundError('Resident not found');

    return safeRecord(resident as unknown as Record<string, unknown>);
  }

  async function createResident(principal: ResidentPrincipal, input: CreateResidentInput) {
    const scope = await getWorkspace(principal);

    const resident = await Resident.create({
      ...scope,
      fullName: input.fullName,
      fatherName: input.fatherName,
      phone: input.phone,
      email: input.email?.toLowerCase() ?? null,
      whatsapp: input.whatsapp ?? null,
      dateOfBirth: input.dateOfBirth ? new Date(`${input.dateOfBirth}T00:00:00.000Z`) : null,
      gender: input.gender ?? null,
      ...identityFields(input.identityNumber),
      guardianName: input.guardianName ?? null,
      guardianPhone: input.guardianPhone ?? null,
      address: input.address ?? null,
      status: 'active',
    });

    const result = await Resident.findOne({
      _id: resident._id,
      ...scope,
    })
      .select('+identityLastDigit')
      .lean()
      .exec();

    if (!result) throw new Error('Created resident could not be retrieved');

    return safeRecord(result as unknown as Record<string, unknown>);
  }

  async function updateResident(
    principal: ResidentPrincipal,
    residentId: string,
    input: UpdateResidentInput,
  ) {
    const scope = await getWorkspace(principal);
    const update: Record<string, unknown> = {};

    if (input.fullName !== undefined) update['fullName'] = input.fullName;
    if (input.fatherName !== undefined) update['fatherName'] = input.fatherName;
    if (input.phone !== undefined) update['phone'] = input.phone;
    if (input.email !== undefined) update['email'] = input.email?.toLowerCase() ?? null;
    if (input.whatsapp !== undefined) update['whatsapp'] = input.whatsapp;
    if (input.dateOfBirth !== undefined) {
      update['dateOfBirth'] = input.dateOfBirth
        ? new Date(`${input.dateOfBirth}T00:00:00.000Z`)
        : null;
    }
    if (input.gender !== undefined) update['gender'] = input.gender;
    if (input.identityNumber !== undefined) {
      Object.assign(update, identityFields(input.identityNumber));
    }
    if (input.guardianName !== undefined) update['guardianName'] = input.guardianName;
    if (input.guardianPhone !== undefined) update['guardianPhone'] = input.guardianPhone;
    if (input.address !== undefined) update['address'] = input.address;
    if (input.status !== undefined) update['status'] = input.status;

    const resident = await Resident.findOneAndUpdate(
      { _id: new Types.ObjectId(residentId), ...scope },
      { $set: update },
      { returnDocument: 'after', runValidators: true },
    )
      .select('+identityLastDigit')
      .lean()
      .exec();

    if (!resident) throw notFoundError('Resident not found');

    return safeRecord(resident as unknown as Record<string, unknown>);
  }

  return {
    listResidents,
    getResident,
    createResident,
    updateResident,
  };
}

export type ResidentsService = ReturnType<typeof createResidentsService>;
