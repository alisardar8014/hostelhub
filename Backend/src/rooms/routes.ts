import type { RequestHandler } from 'express';
import {
  bedIdParamsSchema,
  createBedSchema,
  createRoomSchema,
  roomIdParamsSchema,
  updateBedSchema,
  updateRoomSchema,
} from '@hostelhub/contracts';
import type {
  CreateBedInput,
  CreateRoomInput,
  UpdateBedInput,
  UpdateRoomInput,
} from '@hostelhub/contracts';
import { getPrincipal } from '../auth/middleware.js';
import { getValidated, validate } from '../http/validate.js';
import { sendOk } from '../http/respond.js';
import type { ProtectedRouteRegistrar } from '../routes/registry.js';
import type { OwnerRoomsService } from './service.js';

export function registerOwnerRoomsRoutes(
  protectedApi: ProtectedRouteRegistrar,
  service: OwnerRoomsService,
): void {
  protectedApi.get('/owner/rooms', ['owner'], (async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const principal = getPrincipal(res);
    sendOk(res, await service.listRooms(principal));
  }) as RequestHandler);

  protectedApi.post('/owner/rooms', ['owner'], validate({ body: createRoomSchema }), (async (
    _req,
    res,
  ) => {
    const principal = getPrincipal(res);
    const input = getValidated<CreateRoomInput>(res, 'body');
    sendOk(res, await service.createRoom(principal, input), 201);
  }) as RequestHandler);

  protectedApi.patch(
    '/owner/rooms/:roomId',
    ['owner'],
    validate({ params: roomIdParamsSchema, body: updateRoomSchema }),
    (async (_req, res) => {
      const principal = getPrincipal(res);
      const { roomId } = getValidated<{ roomId: string }>(res, 'params');
      const input = getValidated<UpdateRoomInput>(res, 'body');
      sendOk(res, await service.updateRoom(principal, roomId, input));
    }) as RequestHandler,
  );

  protectedApi.get(
    '/owner/rooms/:roomId/beds',
    ['owner'],
    validate({ params: roomIdParamsSchema }),
    (async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const principal = getPrincipal(res);
      const { roomId } = getValidated<{ roomId: string }>(res, 'params');
      sendOk(res, await service.listBeds(principal, roomId));
    }) as RequestHandler,
  );

  protectedApi.post(
    '/owner/rooms/:roomId/beds',
    ['owner'],
    validate({ params: roomIdParamsSchema, body: createBedSchema }),
    (async (_req, res) => {
      const principal = getPrincipal(res);
      const { roomId } = getValidated<{ roomId: string }>(res, 'params');
      const input = getValidated<CreateBedInput>(res, 'body');
      sendOk(res, await service.createBed(principal, roomId, input), 201);
    }) as RequestHandler,
  );

  protectedApi.patch(
    '/owner/beds/:bedId',
    ['owner'],
    validate({ params: bedIdParamsSchema, body: updateBedSchema }),
    (async (_req, res) => {
      const principal = getPrincipal(res);
      const { bedId } = getValidated<{ bedId: string }>(res, 'params');
      const input = getValidated<UpdateBedInput>(res, 'body');
      sendOk(res, await service.updateBed(principal, bedId, input));
    }) as RequestHandler,
  );
}
