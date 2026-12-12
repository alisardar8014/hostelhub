import { Types } from 'mongoose';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROOM_TYPES } from '@hostelhub/contracts';
import { createDatabase } from '../../src/db/connection.js';
import type { Database } from '../../src/db/connection.js';
import { createMongoAuthStore } from '../../src/auth/mongo-store.js';
import { createPasswordHasher } from '../../src/auth/password.js';
import type { AuthenticatedPrincipal } from '../../src/auth/service.js';
import { createTenantModel, createBranchModel } from '../../src/tenancy/models.js';
import { createHostelModel } from '../../src/hostels/model.js';
import { createResidentModel } from '../../src/residents/resident-model.js';
import { createRoomModel } from '../../src/rooms/room-model.js';
import { createBedModel } from '../../src/rooms/bed-model.js';
import { createAdmissionModel } from '../../src/admissions/admission-model.js';
import { createFeeModel } from '../../src/fees/fee-model.js';
import { createPaymentModel } from '../../src/fees/payment-model.js';
import {
  createStudentsService,
  StudentInvitationInvalidError,
  StudentsAccessDeniedError,
  StudentsConflictError,
  StudentsPasswordError,
} from '../../src/students/service.js';
import {
  hashStudentInvitationToken,
  STUDENT_INVITATION_TTL_MS,
} from '../../src/students/models.js';
import { startReplSet } from '../helpers/mongo-replset.js';

describe('Student invitations and portal MongoDB integration', () => {
  let replSet: MongoMemoryReplSet;
  let database: Database;
  let Tenant: ReturnType<typeof createTenantModel>;
  let Branch: ReturnType<typeof createBranchModel>;
  let Hostel: ReturnType<typeof createHostelModel>;
  let Resident: ReturnType<typeof createResidentModel>;
  let Room: ReturnType<typeof createRoomModel>;
  let Bed: ReturnType<typeof createBedModel>;
  let Admission: ReturnType<typeof createAdmissionModel>;
  let Fee: ReturnType<typeof createFeeModel>;
  let Payment: ReturnType<typeof createPaymentModel>;
  let authStore: ReturnType<typeof createMongoAuthStore>;
  let service: ReturnType<typeof createStudentsService>;

  const now = new Date('2026-12-08T10:00:00.000Z');

  beforeAll(async () => {
    replSet = await startReplSet();
    database = createDatabase(replSet.getUri('hostelhub_students_integration'));
    await database.connect();

    Tenant = createTenantModel(database.connection);
    Branch = createBranchModel(database.connection);
    Hostel = createHostelModel(database.connection);
    Resident = createResidentModel(database.connection);
    Room = createRoomModel(database.connection);
    Bed = createBedModel(database.connection);
    Admission = createAdmissionModel(database.connection);
    Fee = createFeeModel(database.connection);
    Payment = createPaymentModel(database.connection);
    authStore = createMongoAuthStore(database.connection);

    const hasher = createPasswordHasher({
      memoryKiB: 8192,
      passes: 1,
      parallelism: 1,
    });

    service = createStudentsService({
      connection: database.connection,
      authStore,
      hasher,
      clock: () => new Date(now),
    });

    await Promise.all([
      Tenant.init(),
      Branch.init(),
      Hostel.init(),
      Resident.init(),
      Room.init(),
      Bed.init(),
      Admission.init(),
      Fee.init(),
      Payment.init(),
      authStore.initialize(),
      service.initialize(),
    ]);
  });

  afterAll(async () => {
    await database?.disconnect();
    await replSet?.stop();
  });

  async function createWorkspace() {
    const ownerId = new Types.ObjectId();

    const tenant = await Tenant.create({
      name: 'Student Test Tenant',
      slug: `student-${new Types.ObjectId().toString()}`,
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

    const hostel = await Hostel.create({
      name: 'Student Test Hostel',
      type: 'boys',
      ownerName: 'Test Owner',
      ownerEmail: `owner-${ownerId.toString()}@example.com`,
      ownerPhone: '03001234567',
      ownerUserId: ownerId,
      tenantId: tenant._id,
      branchId: branch._id,
      address: {
        addressLine: 'Test Road',
        city: 'Lahore',
        province: 'Punjab',
      },
      totalCapacity: 100,
      allocatedBeds: 0,
      status: 'active',
    });

    const principal = {
      userId: ownerId.toString(),
      email: `owner-${ownerId.toString()}@example.com`,
      role: 'owner',
      sessionFamilyId: new Types.ObjectId().toString(),
      tenantId: tenant._id.toString(),
      branchId: branch._id.toString(),
      branchIds: [branch._id.toString()],
      permissions: [],
    } as AuthenticatedPrincipal;

    return { ownerId, tenant, branch, hostel, principal };
  }

  async function createResident(
    workspace: Awaited<ReturnType<typeof createWorkspace>>,
    email = `student-${new Types.ObjectId().toString()}@example.com`,
  ) {
    return Resident.create({
      tenantId: workspace.tenant._id,
      branchId: workspace.branch._id,
      hostelId: workspace.hostel._id,
      userId: null,
      fullName: 'Test Student',
      fatherName: 'Test Father',
      phone: '03001234567',
      email,
      whatsapp: '03001234567',
      dateOfBirth: new Date('2005-04-15'),
      gender: 'male',
      identityEncrypted: null,
      identityLastDigit: null,
      guardianName: 'Test Guardian',
      guardianPhone: '03007654321',
      address: 'Lahore, Punjab',
      status: 'active',
    });
  }

  async function inviteStudent(
    workspace: Awaited<ReturnType<typeof createWorkspace>>,
    residentId: string,
  ) {
    return service.createInvitation(workspace.principal, residentId);
  }

  async function acceptInvitation(token: string, password = 'Strong-Password-2026!') {
    return service.acceptInvitation({ token, password });
  }

  async function createStudent(
    workspace: Awaited<ReturnType<typeof createWorkspace>>,
    residentEmail?: string,
  ) {
    const resident = await createResident(workspace, residentEmail);
    const invitation = await inviteStudent(workspace, resident._id.toString());
    const accepted = await acceptInvitation(invitation.token);

    const principal = {
      userId: accepted.userId,
      email: invitation.email,
      role: 'student',
      sessionFamilyId: new Types.ObjectId().toString(),
      tenantId: workspace.tenant._id.toString(),
      branchId: workspace.branch._id.toString(),
      branchIds: [workspace.branch._id.toString()],
      permissions: [],
    } as AuthenticatedPrincipal;

    return { resident, principal, userId: accepted.userId };
  }

  async function createFee(
    workspace: Awaited<ReturnType<typeof createWorkspace>>,
    residentId: Types.ObjectId,
    overrides: {
      feeType?: 'monthly_rent' | 'mess' | 'utility' | 'other';
      title?: string;
      billingPeriod?: string;
      amountPaisa?: number;
      paidAmountPaisa?: number;
      cancelledAt?: Date | null;
    } = {},
  ) {
    return Fee.create({
      tenantId: workspace.tenant._id,
      branchId: workspace.branch._id,
      hostelId: workspace.hostel._id,
      residentId,
      feeType: overrides.feeType ?? 'other',
      title: overrides.title ?? 'Test Fee',
      billingPeriod: overrides.billingPeriod ?? '2026-12',
      amountPaisa: overrides.amountPaisa ?? 10000,
      paidAmountPaisa: overrides.paidAmountPaisa ?? 0,
      dueDate: new Date('2026-12-20T00:00:00.000Z'),
      cancelledAt: overrides.cancelledAt ?? null,
    });
  }

  it('stores only the invitation token hash and expires after 48 hours', async () => {
    const workspace = await createWorkspace();
    const resident = await createResident(workspace);

    const invitation = await inviteStudent(workspace, resident._id.toString());

    const stored = await database.connection
      .collection('student_invitations')
      .findOne({ email: invitation.email });

    expect(stored).not.toBeNull();
    expect(stored?.['tokenHash']).toBe(hashStudentInvitationToken(invitation.token));
    expect(stored).not.toHaveProperty('token');
    expect(invitation.expiresAt.getTime() - now.getTime()).toBe(STUDENT_INVITATION_TTL_MS);
  });

  it('creates a student account and links it to the resident after acceptance', async () => {
    const workspace = await createWorkspace();
    const resident = await createResident(workspace);

    const invitation = await inviteStudent(workspace, resident._id.toString());
    const accepted = await acceptInvitation(invitation.token);

    expect(accepted).toMatchObject({
      accepted: true,
      email: invitation.email,
    });

    const user = await authStore.findUserById(accepted.userId);

    expect(user).not.toBeNull();
    expect(user).toMatchObject({
      email: invitation.email,
      role: 'student',
      status: 'active',
      tenantId: workspace.tenant._id.toString(),
      branchId: workspace.branch._id.toString(),
      phone: '03001234567',
      permissions: [],
    });

    const linkedResident = await Resident.findById(resident._id).lean().exec();

    expect(linkedResident?.userId?.toString()).toBe(accepted.userId);

    const storedInvitation = await database.connection
      .collection('student_invitations')
      .findOne({ email: invitation.email });

    expect(storedInvitation?.['consumedAt']).toBeInstanceOf(Date);
  });

  it('rejects an expired invitation without creating an account', async () => {
    const workspace = await createWorkspace();
    const resident = await createResident(workspace);
    const invitation = await inviteStudent(workspace, resident._id.toString());

    await database.connection
      .collection('student_invitations')
      .updateOne(
        { tokenHash: hashStudentInvitationToken(invitation.token) },
        { $set: { expiresAt: new Date(now.getTime() - 1000) } },
      );

    await expect(acceptInvitation(invitation.token)).rejects.toBeInstanceOf(
      StudentInvitationInvalidError,
    );

    expect(await authStore.findUserByEmail(invitation.email)).toBeNull();
  });

  it('rejects reuse of an invitation token', async () => {
    const workspace = await createWorkspace();
    const resident = await createResident(workspace);
    const invitation = await inviteStudent(workspace, resident._id.toString());

    await acceptInvitation(invitation.token);

    await expect(acceptInvitation(invitation.token)).rejects.toBeInstanceOf(
      StudentInvitationInvalidError,
    );
  });

  it('revokes an older invitation when a replacement is created', async () => {
    const workspace = await createWorkspace();
    const resident = await createResident(workspace);

    const first = await inviteStudent(workspace, resident._id.toString());
    const second = await inviteStudent(workspace, resident._id.toString());

    expect(second.token).not.toBe(first.token);

    await expect(acceptInvitation(first.token)).rejects.toBeInstanceOf(
      StudentInvitationInvalidError,
    );

    const accepted = await acceptInvitation(second.token);

    expect(accepted.accepted).toBe(true);
  });

  it('does not consume an invitation when password validation fails', async () => {
    const workspace = await createWorkspace();
    const resident = await createResident(workspace);
    const invitation = await inviteStudent(workspace, resident._id.toString());

    await expect(acceptInvitation(invitation.token, 'weak')).rejects.toBeInstanceOf(
      StudentsPasswordError,
    );

    const stored = await database.connection
      .collection('student_invitations')
      .findOne({ tokenHash: hashStudentInvitationToken(invitation.token) });

    expect(stored?.['consumedAt']).toBeNull();
    expect(await authStore.findUserByEmail(invitation.email)).toBeNull();

    const accepted = await acceptInvitation(invitation.token);
    expect(accepted.accepted).toBe(true);
  });

  it('rejects invitation creation for a resident without an email', async () => {
    const workspace = await createWorkspace();
    const resident = await createResident(workspace, '');

    await expect(inviteStudent(workspace, resident._id.toString())).rejects.toBeInstanceOf(
      StudentsConflictError,
    );
  });

  it('rejects invitation creation for a resident already linked to an account', async () => {
    const workspace = await createWorkspace();
    const resident = await createResident(workspace);

    await Resident.updateOne({ _id: resident._id }, { $set: { userId: new Types.ObjectId() } });

    await expect(inviteStudent(workspace, resident._id.toString())).rejects.toBeInstanceOf(
      StudentsConflictError,
    );
  });

  it('rejects acceptance if the resident email changes after invitation', async () => {
    const workspace = await createWorkspace();
    const resident = await createResident(workspace);
    const invitation = await inviteStudent(workspace, resident._id.toString());

    await Resident.updateOne({ _id: resident._id }, { $set: { email: 'changed@example.com' } });

    await expect(acceptInvitation(invitation.token)).rejects.toBeInstanceOf(
      StudentInvitationInvalidError,
    );

    expect(await authStore.findUserByEmail(invitation.email)).toBeNull();
  });

  it('rejects invitation creation when the tenant is suspended', async () => {
    const workspace = await createWorkspace();
    const resident = await createResident(workspace);

    await Tenant.updateOne({ _id: workspace.tenant._id }, { $set: { status: 'suspended' } });

    await expect(inviteStudent(workspace, resident._id.toString())).rejects.toBeInstanceOf(
      StudentsAccessDeniedError,
    );
  });

  it('rejects invitation creation when the branch is inactive', async () => {
    const workspace = await createWorkspace();
    const resident = await createResident(workspace);

    await Branch.updateOne({ _id: workspace.branch._id }, { $set: { status: 'inactive' } });

    await expect(inviteStudent(workspace, resident._id.toString())).rejects.toBeInstanceOf(
      StudentsAccessDeniedError,
    );
  });

  it('rejects invitation creation when the hostel is inactive', async () => {
    const workspace = await createWorkspace();
    const resident = await createResident(workspace);

    await Hostel.updateOne({ _id: workspace.hostel._id }, { $set: { status: 'suspended' } });

    await expect(inviteStudent(workspace, resident._id.toString())).rejects.toBeInstanceOf(
      StudentsAccessDeniedError,
    );
  });

  it('prevents an owner from inviting a resident from another tenant', async () => {
    const first = await createWorkspace();
    const second = await createWorkspace();
    const resident = await createResident(second);

    await expect(inviteStudent(first, resident._id.toString())).rejects.toBeInstanceOf(
      StudentsConflictError,
    );
  });

  it('rejects a student invitation when the token is malformed', async () => {
    await expect(acceptInvitation('invalid-token')).rejects.toBeInstanceOf(
      StudentInvitationInvalidError,
    );
  });

  it('returns the student profile, active room stay, and correct fee summary', async () => {
    const workspace = await createWorkspace();
    const student = await createStudent(workspace);

    const room = await Room.create({
      tenantId: workspace.tenant._id,
      branchId: workspace.branch._id,
      hostelId: workspace.hostel._id,
      roomNumber: '101',
      floor: '1',
      roomType: ROOM_TYPES[0],
      capacity: 2,
      bedCount: 1,
      status: 'active',
    });

    const bed = await Bed.create({
      tenantId: workspace.tenant._id,
      branchId: workspace.branch._id,
      hostelId: workspace.hostel._id,
      roomId: room._id,
      bedNumber: 'A',
    });

    await Admission.create({
      tenantId: workspace.tenant._id,
      branchId: workspace.branch._id,
      hostelId: workspace.hostel._id,
      residentId: student.resident._id,
      bedId: bed._id,
      status: 'active',
      admissionDate: new Date('2026-12-01T00:00:00.000Z'),
      expectedCheckoutDate: new Date('2027-06-01T00:00:00.000Z'),
      checkedInAt: new Date('2026-12-01T10:00:00.000Z'),
      checkedOutAt: null,
      cancelledAt: null,
      notes: null,
    });

    await createFee(workspace, student.resident._id, {
      title: 'December Rent',
      feeType: 'monthly_rent',
      amountPaisa: 10000,
      paidAmountPaisa: 3000,
    });

    await createFee(workspace, student.resident._id, {
      title: 'December Mess',
      feeType: 'mess',
      amountPaisa: 5000,
      paidAmountPaisa: 0,
    });

    await createFee(workspace, student.resident._id, {
      title: 'Cancelled Utility Fee',
      feeType: 'utility',
      amountPaisa: 9000,
      paidAmountPaisa: 0,
      cancelledAt: new Date('2026-12-05T00:00:00.000Z'),
    });

    const dashboard = await service.getDashboard(student.principal);

    expect(dashboard).toMatchObject({
      profile: {
        residentId: student.resident._id.toString(),
        fullName: 'Test Student',
        fatherName: 'Test Father',
        hostelName: 'Student Test Hostel',
        status: 'active',
      },
      stay: {
        roomNumber: '101',
        bedNumber: 'A',
        floor: '1',
        admissionDate: '2026-12-01T00:00:00.000Z',
        expectedCheckoutDate: '2027-06-01T00:00:00.000Z',
      },
      feeSummary: {
        totalFeesPaisa: 15000,
        totalPaidPaisa: 3000,
        outstandingPaisa: 12000,
        unpaidCount: 2,
      },
    });
  });

  it('does not show a pending admission as the current student stay', async () => {
    const workspace = await createWorkspace();
    const student = await createStudent(workspace);

    const room = await Room.create({
      tenantId: workspace.tenant._id,
      branchId: workspace.branch._id,
      hostelId: workspace.hostel._id,
      roomNumber: '102',
      floor: '1',
      roomType: ROOM_TYPES[0],
      capacity: 2,
      bedCount: 1,
      status: 'active',
    });

    const bed = await Bed.create({
      tenantId: workspace.tenant._id,
      branchId: workspace.branch._id,
      hostelId: workspace.hostel._id,
      roomId: room._id,
      bedNumber: 'B',
    });

    await Admission.create({
      tenantId: workspace.tenant._id,
      branchId: workspace.branch._id,
      hostelId: workspace.hostel._id,
      residentId: student.resident._id,
      bedId: bed._id,
      status: 'pending',
      admissionDate: new Date('2026-12-10T00:00:00.000Z'),
      expectedCheckoutDate: null,
      checkedInAt: null,
      checkedOutAt: null,
      cancelledAt: null,
      notes: null,
    });

    const dashboard = await service.getDashboard(student.principal);

    expect(dashboard).toMatchObject({ stay: null });
  });

  it('returns only the current student fees and marks cancelled fees correctly', async () => {
    const workspace = await createWorkspace();
    const firstStudent = await createStudent(workspace);
    const secondStudent = await createStudent(workspace);

    await createFee(workspace, firstStudent.resident._id, {
      title: 'My Rent',
      feeType: 'monthly_rent',
      amountPaisa: 12000,
      paidAmountPaisa: 2000,
    });

    await createFee(workspace, firstStudent.resident._id, {
      title: 'My Cancelled Fee',
      feeType: 'utility',
      amountPaisa: 3000,
      cancelledAt: new Date('2026-12-05T00:00:00.000Z'),
    });

    await createFee(workspace, secondStudent.resident._id, {
      title: 'Other Student Rent',
      feeType: 'monthly_rent',
      amountPaisa: 20000,
    });

    const result = await service.listMyFees(firstStudent.principal);

    expect(result.items).toHaveLength(2);
    expect(result.items.map((fee) => fee.title)).toEqual(
      expect.arrayContaining(['My Rent', 'My Cancelled Fee']),
    );
    expect(result.items.map((fee) => fee.title)).not.toContain('Other Student Rent');

    const rent = result.items.find((fee) => fee.title === 'My Rent');
    const cancelled = result.items.find((fee) => fee.title === 'My Cancelled Fee');

    expect(rent).toMatchObject({
      residentId: firstStudent.resident._id.toString(),
      residentName: 'Test Student',
      amountPaisa: 12000,
      paidAmountPaisa: 2000,
      balancePaisa: 10000,
      status: 'partially_paid',
    });

    expect(cancelled).toMatchObject({
      title: 'My Cancelled Fee',
      status: 'cancelled',
    });
  });

  it('returns only the current student payment history', async () => {
    const workspace = await createWorkspace();
    const firstStudent = await createStudent(workspace);
    const secondStudent = await createStudent(workspace);

    const firstFee = await createFee(workspace, firstStudent.resident._id, {
      title: 'First Student Fee',
    });

    const secondFee = await createFee(workspace, secondStudent.resident._id, {
      title: 'Second Student Fee',
    });

    await Payment.create({
      tenantId: workspace.tenant._id,
      branchId: workspace.branch._id,
      hostelId: workspace.hostel._id,
      feeId: firstFee._id,
      residentId: firstStudent.resident._id,
      amountPaisa: 4000,
      paymentDate: new Date('2026-12-08T09:00:00.000Z'),
      method: 'easypaisa',
      reference: 'PAY-FIRST-001',
      notes: 'First student payment',
      createdBy: workspace.ownerId,
    });

    await Payment.create({
      tenantId: workspace.tenant._id,
      branchId: workspace.branch._id,
      hostelId: workspace.hostel._id,
      feeId: secondFee._id,
      residentId: secondStudent.resident._id,
      amountPaisa: 6000,
      paymentDate: new Date('2026-12-08T09:30:00.000Z'),
      method: 'cash',
      reference: 'PAY-SECOND-001',
      notes: 'Second student payment',
      createdBy: workspace.ownerId,
    });

    const result = await service.listMyPayments(firstStudent.principal);

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      feeId: firstFee._id.toString(),
      amountPaisa: 4000,
      method: 'easypaisa',
      reference: 'PAY-FIRST-001',
      notes: 'First student payment',
    });

    expect(result.items.map((payment) => payment.reference)).not.toContain('PAY-SECOND-001');
  });

  it('rejects dashboard, fees, and payments access for an owner account', async () => {
    const workspace = await createWorkspace();

    await expect(service.getDashboard(workspace.principal)).rejects.toBeInstanceOf(
      StudentsAccessDeniedError,
    );

    await expect(service.listMyFees(workspace.principal)).rejects.toBeInstanceOf(
      StudentsAccessDeniedError,
    );

    await expect(service.listMyPayments(workspace.principal)).rejects.toBeInstanceOf(
      StudentsAccessDeniedError,
    );
  });

  it('rejects student portal access when the tenant is suspended', async () => {
    const workspace = await createWorkspace();
    const student = await createStudent(workspace);

    await Tenant.updateOne({ _id: workspace.tenant._id }, { $set: { status: 'suspended' } });

    await expect(service.getDashboard(student.principal)).rejects.toBeInstanceOf(
      StudentsAccessDeniedError,
    );
  });

  it('rejects student portal access when the branch is inactive', async () => {
    const workspace = await createWorkspace();
    const student = await createStudent(workspace);

    await Branch.updateOne({ _id: workspace.branch._id }, { $set: { status: 'inactive' } });

    await expect(service.listMyFees(student.principal)).rejects.toBeInstanceOf(
      StudentsAccessDeniedError,
    );
  });

  it('rejects student portal access when the hostel is inactive', async () => {
    const workspace = await createWorkspace();
    const student = await createStudent(workspace);

    await Hostel.updateOne({ _id: workspace.hostel._id }, { $set: { status: 'suspended' } });

    await expect(service.listMyPayments(student.principal)).rejects.toBeInstanceOf(
      StudentsAccessDeniedError,
    );
  });
});
