import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PermissionKey, ResidentRecord } from '@hostelhub/contracts';
import { registerResidentsRoutes } from '../../src/residents/routes.js';
import type { ResidentPrincipal, ResidentsService } from '../../src/residents/service.js';
import { bearer, loginAs } from '../helpers/auth-http.js';
import { buildTestApp } from '../helpers/test-app.js';

const RESIDENT_ID = '123456789012345678901234';

const resident: ResidentRecord = {
  _id: RESIDENT_ID,
  fullName: 'Test Resident',
  fatherName: 'Test Father',
  phone: '03001234567',
  email: null,
  whatsapp: null,
  dateOfBirth: null,
  gender: null,
  identityMasked: null,
  guardianName: null,
  guardianPhone: null,
  address: null,
  status: 'active',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const createInput = {
  fullName: 'Test Resident',
  fatherName: 'Test Father',
  phone: '03001234567',
};

function createHarness() {
  const service = {
    listResidents: vi.fn((_principal: ResidentPrincipal) => Promise.resolve({ items: [resident] })),
    getResident: vi.fn((_principal: ResidentPrincipal, _id: string) => Promise.resolve(resident)),
    createResident: vi.fn((_principal: ResidentPrincipal, _input: unknown) =>
      Promise.resolve(resident),
    ),
    updateResident: vi.fn((_principal: ResidentPrincipal, _id: string, _input: unknown) =>
      Promise.resolve(resident),
    ),
  } as unknown as ResidentsService;

  const { app, auth } = buildTestApp({
    extendProtected: (api) => registerResidentsRoutes(api, service),
  });

  return { app, auth, service };
}

async function getAuthorization(
  app: ReturnType<typeof buildTestApp>['app'],
  auth: ReturnType<typeof buildTestApp>['auth'],
  options: {
    role?: 'owner' | 'staff' | 'student';
    permissions?: PermissionKey[];
  } = {},
) {
  const user = await auth.createUser({
    role: options.role ?? 'staff',
    permissions: options.permissions ?? [],
    tenantId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    branchId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
    branchIds: ['bbbbbbbbbbbbbbbbbbbbbbbb'],
  });

  const session = await loginAs(app, user.email, user.password);
  return bearer(session.accessToken);
}

describe('resident HTTP route authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows owners to access resident routes without individual permissions', async () => {
    const { app, auth, service } = createHarness();
    const authorization = await getAuthorization(app, auth, { role: 'owner' });

    const list = await request(app).get('/api/v1/residents').set('Authorization', authorization);

    const create = await request(app)
      .post('/api/v1/residents')
      .set('Authorization', authorization)
      .send(createInput);

    expect(list.status).toBe(200);
    expect(list.headers['cache-control']).toBe('no-store');
    expect(create.status).toBe(201);
    expect(service.listResidents).toHaveBeenCalledTimes(1);
    expect(service.createResident).toHaveBeenCalledTimes(1);
  });

  it('allows staff with read permission to list and view residents only', async () => {
    const { app, auth, service } = createHarness();
    const authorization = await getAuthorization(app, auth, {
      permissions: ['residents.read'],
    });

    const list = await request(app).get('/api/v1/residents').set('Authorization', authorization);

    const detail = await request(app)
      .get(`/api/v1/residents/${RESIDENT_ID}`)
      .set('Authorization', authorization);

    const create = await request(app)
      .post('/api/v1/residents')
      .set('Authorization', authorization)
      .send(createInput);

    const update = await request(app)
      .patch(`/api/v1/residents/${RESIDENT_ID}`)
      .set('Authorization', authorization)
      .send({ status: 'inactive' });

    expect(list.status).toBe(200);
    expect(detail.status).toBe(200);
    expect(create.status).toBe(403);
    expect(update.status).toBe(403);
    expect(service.listResidents).toHaveBeenCalledTimes(1);
    expect(service.getResident).toHaveBeenCalledTimes(1);
    expect(service.createResident).not.toHaveBeenCalled();
    expect(service.updateResident).not.toHaveBeenCalled();
  });

  it('allows staff with write permission to create and update, but not read', async () => {
    const { app, auth, service } = createHarness();
    const authorization = await getAuthorization(app, auth, {
      permissions: ['residents.write'],
    });

    const list = await request(app).get('/api/v1/residents').set('Authorization', authorization);

    const detail = await request(app)
      .get(`/api/v1/residents/${RESIDENT_ID}`)
      .set('Authorization', authorization);

    const create = await request(app)
      .post('/api/v1/residents')
      .set('Authorization', authorization)
      .send(createInput);

    const update = await request(app)
      .patch(`/api/v1/residents/${RESIDENT_ID}`)
      .set('Authorization', authorization)
      .send({ status: 'inactive' });

    expect(list.status).toBe(403);
    expect(detail.status).toBe(403);
    expect(create.status).toBe(201);
    expect(update.status).toBe(200);
    expect(service.listResidents).not.toHaveBeenCalled();
    expect(service.getResident).not.toHaveBeenCalled();
    expect(service.createResident).toHaveBeenCalledTimes(1);
    expect(service.updateResident).toHaveBeenCalledTimes(1);
  });

  it('allows staff with both permissions to use all resident routes', async () => {
    const { app, auth, service } = createHarness();
    const authorization = await getAuthorization(app, auth, {
      permissions: ['residents.read', 'residents.write'],
    });

    const list = await request(app).get('/api/v1/residents').set('Authorization', authorization);

    const detail = await request(app)
      .get(`/api/v1/residents/${RESIDENT_ID}`)
      .set('Authorization', authorization);

    const create = await request(app)
      .post('/api/v1/residents')
      .set('Authorization', authorization)
      .send(createInput);

    const update = await request(app)
      .patch(`/api/v1/residents/${RESIDENT_ID}`)
      .set('Authorization', authorization)
      .send({ status: 'inactive' });

    expect(list.status).toBe(200);
    expect(detail.status).toBe(200);
    expect(create.status).toBe(201);
    expect(update.status).toBe(200);
    expect(service.listResidents).toHaveBeenCalledTimes(1);
    expect(service.getResident).toHaveBeenCalledTimes(1);
    expect(service.createResident).toHaveBeenCalledTimes(1);
    expect(service.updateResident).toHaveBeenCalledTimes(1);
  });

  it('denies staff with no resident permissions', async () => {
    const { app, auth, service } = createHarness();
    const authorization = await getAuthorization(app, auth);

    const response = await request(app)
      .get('/api/v1/residents')
      .set('Authorization', authorization);

    expect(response.status).toBe(403);
    expect(service.listResidents).not.toHaveBeenCalled();
  });

  it('denies students even if they have resident permissions', async () => {
    const { app, auth, service } = createHarness();
    const authorization = await getAuthorization(app, auth, {
      role: 'student',
      permissions: ['residents.read', 'residents.write'],
    });

    const response = await request(app)
      .get('/api/v1/residents')
      .set('Authorization', authorization);

    expect(response.status).toBe(403);
    expect(service.listResidents).not.toHaveBeenCalled();
  });

  it('rejects requests without authentication', async () => {
    const { app, service } = createHarness();

    const response = await request(app).get('/api/v1/residents');

    expect(response.status).toBe(401);
    expect(service.listResidents).not.toHaveBeenCalled();
  });
});
