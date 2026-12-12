import { Types } from 'mongoose';
import type { Connection } from 'mongoose';
import type {
  BedRecord,
  CreateBedInput,
  CreateRoomInput,
  UpdateBedInput,
  UpdateRoomInput,
} from '@hostelhub/contracts';
import { AppError, notFoundError } from '../http/errors.js';
import { createHostelModel } from '../hostels/model.js';
import { createTenantModel, createBranchModel } from '../tenancy/models.js';
import { createRoomModel } from './room-model.js';
import { createBedModel } from './bed-model.js';

export interface OwnerRoomsPrincipal {
  userId: string;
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

function safeRecord(value: Record<string, unknown>) {
  const id = (item: unknown): string => {
    if (item instanceof Types.ObjectId) return item.toHexString();
    return typeof item === 'string' ? item : '';
  };
  const iso = (item: unknown): string => (item instanceof Date ? item.toISOString() : '');

  return {
    ...value,
    _id: id(value._id),
    ...(value.roomId !== undefined ? { roomId: id(value.roomId) } : {}),
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

function safeBedRecord(value: Record<string, unknown>): BedRecord {
  const id = (item: unknown): string => {
    if (item instanceof Types.ObjectId) return item.toHexString();
    return typeof item === 'string' ? item : '';
  };

  const iso = (item: unknown): string => (item instanceof Date ? item.toISOString() : '');

  if (value.status !== 'available' && value.status !== 'maintenance') {
    throw new Error('Invalid bed status');
  }

  return {
    _id: id(value._id),
    roomId: id(value.roomId),
    bedNumber: typeof value.bedNumber === 'string' ? value.bedNumber : '',
    status: value.status,
    createdAt: iso(value.createdAt),
    updatedAt: iso(value.updatedAt),
  };
}

export function createOwnerRoomsService(connection: Connection) {
  const Tenant = createTenantModel(connection);
  const Branch = createBranchModel(connection);
  const Hostel = createHostelModel(connection);
  const Room = createRoomModel(connection);
  const Bed = createBedModel(connection);

  async function getWorkspace(principal: OwnerRoomsPrincipal) {
    if (
      !Types.ObjectId.isValid(principal.userId) ||
      !principal.tenantId ||
      !principal.branchId ||
      !Types.ObjectId.isValid(principal.tenantId) ||
      !Types.ObjectId.isValid(principal.branchId)
    ) {
      throw notFoundError('Owner workspace is unavailable');
    }

    const tenantId = new Types.ObjectId(principal.tenantId);
    const branchId = new Types.ObjectId(principal.branchId);
    const ownerUserId = new Types.ObjectId(principal.userId);

    const tenant = await Tenant.findOne({
      _id: tenantId,
      status: { $in: ['trial', 'active'] },
    })
      .select('_id')
      .lean()
      .exec();

    if (!tenant) throw notFoundError('Owner workspace is unavailable');

    const branch = await Branch.findOne({
      _id: branchId,
      tenantId,
      status: 'active',
    })
      .select('_id')
      .lean()
      .exec();

    if (!branch) throw notFoundError('Owner workspace is unavailable');

    const hostel = await Hostel.findOne({
      ownerUserId,
      tenantId,
      branchId,
      status: 'active',
    })
      .select('_id totalCapacity allocatedBeds')
      .lean()
      .exec();

    if (!hostel) throw notFoundError('Active owner hostel is unavailable');

    return {
      tenantId,
      branchId,
      hostelId: hostel._id,
    };
  }

  async function listRooms(principal: OwnerRoomsPrincipal) {
    const scope = await getWorkspace(principal);
    const items = await Room.find(scope).sort({ roomNumber: 1 }).lean().exec();
    return {
      items: items.map((item) => safeRecord(item as unknown as Record<string, unknown>)),
    };
  }

  async function createRoom(principal: OwnerRoomsPrincipal, input: CreateRoomInput) {
    const scope = await getWorkspace(principal);

    try {
      const room = await Room.create({
        ...scope,
        roomNumber: input.roomNumber,
        floor: input.floor ?? null,
        roomType: input.roomType,
        capacity: input.capacity,
        bedCount: 0,
        status: 'active',
      });
      return safeRecord(room.toObject() as unknown as Record<string, unknown>);
    } catch (error) {
      if (isDuplicateKey(error)) throw conflict('A room with this number already exists');
      throw error;
    }
  }

  async function updateRoom(
    principal: OwnerRoomsPrincipal,
    roomId: string,
    input: UpdateRoomInput,
  ) {
    const scope = await getWorkspace(principal);
    const roomObjectId = new Types.ObjectId(roomId);
    const existing = await Room.findOne({ _id: roomObjectId, ...scope })
      .lean()
      .exec();

    if (!existing) throw notFoundError('Room not found');

    if (input.capacity !== undefined && input.capacity < existing.bedCount) {
      throw conflict('Room capacity cannot be lower than its current number of beds');
    }

    const update: Record<string, unknown> = {};
    if (input.roomNumber !== undefined) update['roomNumber'] = input.roomNumber;
    if (input.floor !== undefined) update['floor'] = input.floor;
    if (input.roomType !== undefined) update['roomType'] = input.roomType;
    if (input.capacity !== undefined) update['capacity'] = input.capacity;
    if (input.status !== undefined) update['status'] = input.status;

    try {
      const room = await Room.findOneAndUpdate(
        { _id: roomObjectId, ...scope },
        { $set: update },
        { returnDocument: 'after', runValidators: true },
      )
        .lean()
        .exec();

      if (!room) throw notFoundError('Room not found');
      return safeRecord(room as unknown as Record<string, unknown>);
    } catch (error) {
      if (isDuplicateKey(error)) throw conflict('A room with this number already exists');
      throw error;
    }
  }

  async function listBeds(principal: OwnerRoomsPrincipal, roomId: string) {
    const scope = await getWorkspace(principal);
    const room = await Room.findOne({
      _id: new Types.ObjectId(roomId),
      ...scope,
    })
      .select('_id')
      .lean()
      .exec();

    if (!room) throw notFoundError('Room not found');

    const items = await Bed.find({ ...scope, roomId: room._id })
      .sort({ bedNumber: 1 })
      .lean()
      .exec();

    return {
      items: items.map((item) => safeBedRecord(item as unknown as Record<string, unknown>)),
    };
  }

  async function createBed(principal: OwnerRoomsPrincipal, roomId: string, input: CreateBedInput) {
    const scope = await getWorkspace(principal);
    const roomObjectId = new Types.ObjectId(roomId);
    const session = await connection.startSession();
    const result: { value: BedRecord | null } = { value: null };

    try {
      await session.withTransaction(async () => {
        const room = await Room.findOneAndUpdate(
          {
            _id: roomObjectId,
            ...scope,
            status: 'active',
            $expr: { $lt: [{ $ifNull: ['$bedCount', 0] }, '$capacity'] },
          },
          { $inc: { bedCount: 1 } },
          { session, returnDocument: 'after' },
        )
          .lean()
          .exec();

        if (!room) {
          const exists = await Room.exists({ _id: roomObjectId, ...scope }).session(session);
          if (!exists) throw notFoundError('Room not found');
          throw conflict('This room has reached its bed capacity or is under maintenance');
        }

        const hostel = await Hostel.findOneAndUpdate(
          {
            _id: scope.hostelId,
            tenantId: scope.tenantId,
            branchId: scope.branchId,
            status: 'active',
            $expr: {
              $lt: [{ $ifNull: ['$allocatedBeds', 0] }, '$totalCapacity'],
            },
          },
          { $inc: { allocatedBeds: 1 } },
          { session, returnDocument: 'after' },
        )
          .lean()
          .exec();

        if (!hostel) {
          throw conflict('The hostel has reached its registered total bed capacity');
        }

        const [bed] = await Bed.create(
          [
            {
              ...scope,
              roomId: roomObjectId,
              bedNumber: input.bedNumber,
              status: 'available',
            },
          ],
          { session },
        );

        if (!bed) throw new Error('Bed creation failed');
        result.value = safeBedRecord(bed.toObject() as unknown as Record<string, unknown>);
      });
    } catch (error) {
      if (isDuplicateKey(error))
        throw conflict('A bed with this number already exists in this room');
      throw error;
    } finally {
      await session.endSession();
    }

    if (!result.value) throw new Error('Bed creation transaction did not return a result');
    return result.value;
  }

  async function updateBed(principal: OwnerRoomsPrincipal, bedId: string, input: UpdateBedInput) {
    const scope = await getWorkspace(principal);
    const bed = await Bed.findOneAndUpdate(
      { _id: new Types.ObjectId(bedId), ...scope },
      { $set: { status: input.status } },
      { returnDocument: 'after', runValidators: true },
    )
      .lean()
      .exec();

    if (!bed) throw notFoundError('Bed not found');
    return safeBedRecord(bed as unknown as Record<string, unknown>);
  }

  return {
    listRooms,
    createRoom,
    updateRoom,
    listBeds,
    createBed,
    updateBed,
  };
}

export type OwnerRoomsService = ReturnType<typeof createOwnerRoomsService>;
