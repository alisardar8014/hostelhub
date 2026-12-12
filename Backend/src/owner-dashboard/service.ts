import { Types } from 'mongoose';
import type { Connection } from 'mongoose';
import { notFoundError } from '../http/errors.js';
import { createTenantModel, createBranchModel } from '../tenancy/models.js';
import { createHostelModel } from '../hostels/model.js';

export interface OwnerDashboardPrincipal {
  userId: string;
  tenantId: string | null;
  branchId: string | null;
}

export function createOwnerDashboardService(connection: Connection) {
  const Tenant = createTenantModel(connection);
  const Branch = createBranchModel(connection);
  const Hostel = createHostelModel(connection);

  async function getDashboard(principal: OwnerDashboardPrincipal) {
    // Never accept tenant, branch, or owner identifiers from request input.
    // These identifiers must come from the authenticated principal.
    if (
      !Types.ObjectId.isValid(principal.userId) ||
      !principal.tenantId ||
      !principal.branchId ||
      !Types.ObjectId.isValid(principal.tenantId) ||
      !Types.ObjectId.isValid(principal.branchId)
    ) {
      throw notFoundError('Owner workspace is unavailable');
    }

    const tenantObjectId = new Types.ObjectId(principal.tenantId);
    const branchObjectId = new Types.ObjectId(principal.branchId);
    const ownerObjectId = new Types.ObjectId(principal.userId);

    const tenant = await Tenant.findOne({
      _id: tenantObjectId,
      status: { $in: ['trial', 'active'] },
    })
      .select('_id name status trialEndsAt')
      .lean()
      .exec();

    if (!tenant) {
      throw notFoundError('Owner workspace is unavailable');
    }

    const branch = await Branch.findOne({
      _id: branchObjectId,
      tenantId: tenantObjectId,
      status: 'active',
    })
      .select('_id name code city province')
      .lean()
      .exec();

    if (!branch) {
      throw notFoundError('Owner workspace is unavailable');
    }

    // All three identifiers must match the authenticated principal.
    // Legacy records without tenant/branch links remain inaccessible.
    const hostel = await Hostel.findOne({
      ownerUserId: ownerObjectId,
      tenantId: tenantObjectId,
      branchId: branchObjectId,
    })
      .select('_id name type status address.city address.province totalCapacity')
      .lean()
      .exec();

    return {
      tenant: {
        name: tenant.name,
        status: tenant.status as 'trial' | 'active',
        trialEndsAt: tenant.trialEndsAt?.toISOString() ?? null,
      },
      branch: {
        id: branch._id.toHexString(),
        name: branch.name,
        code: branch.code,
        city: branch.city,
        province: branch.province,
      },
      hostel: hostel
        ? {
            name: hostel.name,
            type: hostel.type,
            status: hostel.status,
            city: hostel.address.city,
            province: hostel.address.province,
            totalCapacity: hostel.totalCapacity,
          }
        : null,
    };
  }

  return { getDashboard };
}

export type OwnerDashboardService = ReturnType<typeof createOwnerDashboardService>;
