import { z } from 'zod';
import { successEnvelopeSchema } from './api.js';

export const ROOM_TYPES = ['single', 'double', 'triple', 'dormitory'] as const;
export const ROOM_STATUSES = ['active', 'maintenance'] as const;
export const BED_STATUSES = ['available', 'maintenance'] as const;

export const roomTypeSchema = z.enum(ROOM_TYPES);
export const roomStatusSchema = z.enum(ROOM_STATUSES);
export const bedStatusSchema = z.enum(BED_STATUSES);

export const createRoomSchema = z
  .object({
    roomNumber: z.string().trim().min(1).max(30),
    floor: z.string().trim().max(50).optional(),
    roomType: roomTypeSchema,
    capacity: z.number().int().min(1).max(20),
  })
  .strict();

export const updateRoomSchema = z
  .object({
    roomNumber: z.string().trim().min(1).max(30).optional(),
    floor: z.string().trim().max(50).nullable().optional(),
    roomType: roomTypeSchema.optional(),
    capacity: z.number().int().min(1).max(20).optional(),
    status: roomStatusSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update');

export const createBedSchema = z
  .object({
    bedNumber: z.string().trim().min(1).max(30),
  })
  .strict();

export const updateBedSchema = z
  .object({
    status: bedStatusSchema,
  })
  .strict();

export const roomIdParamsSchema = z.object({
  roomId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid room ID'),
});

export const bedIdParamsSchema = z.object({
  bedId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid bed ID'),
});

export const roomRecordSchema = z.object({
  _id: z.string().regex(/^[a-f\d]{24}$/i),
  roomNumber: z.string(),
  floor: z.string().nullable(),
  roomType: roomTypeSchema,
  capacity: z.number().int(),
  bedCount: z.number().int(),
  status: roomStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const bedRecordSchema = z.object({
  _id: z.string().regex(/^[a-f\d]{24}$/i),
  roomId: z.string().regex(/^[a-f\d]{24}$/i),
  bedNumber: z.string(),
  status: bedStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const roomListDataSchema = z.object({
  items: z.array(roomRecordSchema),
});

export const bedListDataSchema = z.object({
  items: z.array(bedRecordSchema),
});

export const roomListResponseSchema = successEnvelopeSchema(roomListDataSchema);
export const roomResponseSchema = successEnvelopeSchema(roomRecordSchema);
export const bedListResponseSchema = successEnvelopeSchema(bedListDataSchema);
export const bedResponseSchema = successEnvelopeSchema(bedRecordSchema);

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;
export type CreateBedInput = z.infer<typeof createBedSchema>;
export type UpdateBedInput = z.infer<typeof updateBedSchema>;
export type RoomRecord = z.infer<typeof roomRecordSchema>;
export type BedRecord = z.infer<typeof bedRecordSchema>;
