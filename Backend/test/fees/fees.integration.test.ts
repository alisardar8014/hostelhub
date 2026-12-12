import { Types } from 'mongoose';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createDatabase } from '../../src/db/connection.js';
import type { Database } from '../../src/db/connection.js';
import { createMongoAuthStore } from '../../src/auth/mongo-store.js';
import { createTenantModel, createBranchModel } from '../../src/tenancy/models.js';
import { createHostelModel } from '../../src/hostels/model.js';
import { createResidentModel } from '../../src/residents/resident-model.js';
import { createFeeModel } from '../../src/fees/fee-model.js';
import { createPaymentModel } from '../../src/fees/payment-model.js';
import { createFeesService } from '../../src/fees/service.js';
import { startReplSet } from '../helpers/mongo-replset.js';

describe('Resident fee suspension integration', () => {
  let replSet: MongoMemoryReplSet;
  let database: Database;

  let Tenant: ReturnType<typeof createTenantModel>;
  let Branch: ReturnType<typeof createBranchModel>;
  let Hostel: ReturnType<typeof createHostelModel>;
  let Resident: ReturnType<typeof createResidentModel>;
  let Fee: ReturnType<typeof createFeeModel>;
  let Payment: ReturnType<typeof createPaymentModel>;

  let authStore: ReturnType<typeof createMongoAuthStore>;
  let fees: ReturnType<typeof createFeesService>;

  beforeAll(async () => {
    replSet = await startReplSet();

    database = createDatabase(replSet.getUri('hostelhub_fee_suspension'));
    await database.connect();

    authStore = createMongoAuthStore(database.connection);

    Tenant = createTenantModel(database.connection);
    Branch = createBranchModel(database.connection);
    Hostel = createHostelModel(database.connection);
    Resident = createResidentModel(database.connection);
    Fee = createFeeModel(database.connection);
    Payment = createPaymentModel(database.connection);

    await Promise.all([
      authStore.initialize(),
      Tenant.init(),
      Branch.init(),
      Hostel.init(),
      Resident.init(),
      Fee.init(),
      Payment.init(),
    ]);

    fees = createFeesService(database.connection, authStore);
  });

  afterAll(async () => {
    await database?.disconnect();
    await replSet?.stop();
  });

  async function createFixture(studentRole: 'student' | 'staff' | 'owner' = 'student') {
    const tenant = await Tenant.create({
      name: 'Fee Test Tenant',
      slug: `fee-${new Types.ObjectId().toString()}`,
      status: 'trial',
      trialEndsAt: new Date('2027-01-01T00:00:00.000Z'),
    });

    const branch = await Branch.create({
      tenantId: tenant._id,
      name: 'Main Branch',
      code: 'MAIN',
      status: 'active',
      city: 'Lahore',
      province: 'Punjab',
    });

    const owner = await authStore.createUser({
      email: `owner-${new Types.ObjectId().toString()}@example.com`,
      passwordHash: 'test-hash',
      role: 'owner',
      tenantId: tenant._id.toString(),
      branchId: branch._id.toString(),
    });

    const linkedUser = await authStore.createUser({
      email: `linked-${new Types.ObjectId().toString()}@example.com`,
      passwordHash: 'test-hash',
      role: studentRole,
      tenantId: tenant._id.toString(),
      branchId: branch._id.toString(),
    });

    const hostel = await Hostel.create({
      name: 'Fee Test Hostel',
      type: 'boys',
      ownerName: 'Test Owner',
      ownerEmail: owner.email,
      ownerPhone: '03001234567',
      ownerUserId: new Types.ObjectId(owner.id),
      tenantId: tenant._id,
      branchId: branch._id,
      address: {
        addressLine: 'Test Road',
        city: 'Lahore',
        province: 'Punjab',
      },
      totalCapacity: 20,
      allocatedBeds: 0,
      status: 'active',
    });

    const resident = await Resident.create({
      tenantId: tenant._id,
      branchId: branch._id,
      hostelId: hostel._id,
      userId: new Types.ObjectId(linkedUser.id),
      fullName: 'Test Resident',
      fatherName: 'Test Father',
      phone: '03001234567',
      status: 'active',
    });

    const principal = {
      userId: owner.id,
      role: 'owner' as const,
      tenantId: tenant._id.toString(),
      branchId: branch._id.toString(),
    };

    return {
      tenant,
      branch,
      hostel,
      resident,
      owner,
      linkedUser,
      principal,
    };
  }

  async function createOverdueFee(
    fixture: Awaited<ReturnType<typeof createFixture>>,
    amountPaisa = 100_000,
  ) {
    return Fee.create({
      tenantId: fixture.tenant._id,
      branchId: fixture.branch._id,
      hostelId: fixture.hostel._id,
      residentId: fixture.resident._id,
      feeType: 'monthly_rent',
      title: 'December Rent',
      billingPeriod: '2026-12',
      amountPaisa,
      paidAmountPaisa: 0,
      dueDate: new Date('2026-12-01T00:00:00.000Z'),
      notes: null,
      cancelledAt: null,
    });
  }

  const graceBoundary = new Date('2026-12-08T00:00:00.000Z');

  it('keeps student active before the full 7-day grace period expires', async () => {
    const fixture = await createFixture();
    await createOverdueFee(fixture);

    await fees.reconcileAllResidents(new Date('2026-12-07T23:59:59.999Z'));

    const user = await authStore.findUserById(fixture.linkedUser.id);

    expect(user?.status).toBe('active');
    expect(user?.feeSuspendedAt).toBeNull();
  });

  it('suspends student when the 7-day grace period expires with outstanding fees', async () => {
    const fixture = await createFixture();
    await createOverdueFee(fixture);

    await fees.reconcileAllResidents(graceBoundary);

    const user = await authStore.findUserById(fixture.linkedUser.id);

    expect(user?.status).toBe('disabled');
    expect(user?.feeSuspendedAt).toBeInstanceOf(Date);
    expect(user?.tokenVersion).toBe(1);
  });

  it('keeps student active when all fees are paid before reconciliation', async () => {
    const fixture = await createFixture();
    const fee = await createOverdueFee(fixture);

    await Fee.updateOne({ _id: fee._id }, { $set: { paidAmountPaisa: fee.amountPaisa } });

    await fees.reconcileAllResidents(graceBoundary);

    const user = await authStore.findUserById(fixture.linkedUser.id);

    expect(user?.status).toBe('active');
    expect(user?.feeSuspendedAt).toBeNull();
  });

  it('does not reactivate a suspended student after a partial payment', async () => {
    const fixture = await createFixture();
    const fee = await createOverdueFee(fixture);

    await fees.reconcileAllResidents(graceBoundary);

    await fees.recordPayment(fixture.principal, fee._id.toString(), {
      amountPaisa: 40_000,
      paymentDate: '2026-12-08',
      method: 'cash',
    });

    const user = await authStore.findUserById(fixture.linkedUser.id);

    expect(user?.status).toBe('disabled');
    expect(user?.feeSuspendedAt).toBeInstanceOf(Date);

    const updatedFee = await Fee.findById(fee._id).lean().exec();

    expect(updatedFee?.paidAmountPaisa).toBe(40_000);
  });

  it('reactivates a fee-suspended student after full payment', async () => {
    const fixture = await createFixture();
    const fee = await createOverdueFee(fixture);

    await fees.reconcileAllResidents(graceBoundary);

    const suspended = await authStore.findUserById(fixture.linkedUser.id);
    expect(suspended?.status).toBe('disabled');

    await fees.recordPayment(fixture.principal, fee._id.toString(), {
      amountPaisa: 100_000,
      paymentDate: '2026-12-08',
      method: 'easypaisa',
      reference: 'TEST-PAYMENT-001',
    });

    const user = await authStore.findUserById(fixture.linkedUser.id);

    expect(user?.status).toBe('active');
    expect(user?.feeSuspendedAt).toBeNull();
    expect(user?.tokenVersion).toBe(2);
  });

  it('does not reactivate an account manually disabled by an administrator', async () => {
    const fixture = await createFixture();

    await authStore.setUserStatus(fixture.linkedUser.id, 'disabled');

    await fees.reconcileAllResidents(graceBoundary);

    const user = await authStore.findUserById(fixture.linkedUser.id);

    expect(user?.status).toBe('disabled');
    expect(user?.feeSuspendedAt).toBeNull();
  });

  it.each(['staff', 'owner'] as const)(
    'does not suspend a linked %s account because of overdue resident fees',
    async (role) => {
      const fixture = await createFixture(role);
      await createOverdueFee(fixture);

      await fees.reconcileAllResidents(graceBoundary);

      const user = await authStore.findUserById(fixture.linkedUser.id);

      expect(user?.role).toBe(role);
      expect(user?.status).toBe('active');
      expect(user?.feeSuspendedAt).toBeNull();
      expect(user?.tokenVersion).toBe(0);
    },
  );

  it('does not change resident records when suspending the student account', async () => {
    const fixture = await createFixture();
    await createOverdueFee(fixture);

    const residentBefore = await Resident.findById(fixture.resident._id).lean().exec();

    await fees.reconcileAllResidents(graceBoundary);

    const residentAfter = await Resident.findById(fixture.resident._id).lean().exec();

    expect(residentAfter?.status).toBe(residentBefore?.status);
    expect(residentAfter?.userId?.toString()).toBe(residentBefore?.userId?.toString());
  });
});
