import mongoose from 'mongoose';
import type { Connection, Model, Types } from 'mongoose';

export type TenantStatus = 'trial' | 'active' | 'suspended' | 'closed';
export type BranchStatus = 'active' | 'inactive';

interface TenantDoc {
  name: string;
  slug: string;
  status: TenantStatus;
  trialEndsAt: Date | null;
}

interface BranchDoc {
  tenantId: Types.ObjectId;
  name: string;
  code: string;
  status: BranchStatus;
  addressLine: string | null;
  city: string | null;
  province: string | null;
}

export function createTenantModel(connection: Connection): Model<TenantDoc> {
  const schema = new mongoose.Schema<TenantDoc>(
    {
      name: { type: String, required: true, trim: true, maxlength: 150 },
      slug: { type: String, required: true, lowercase: true, trim: true, maxlength: 100 },
      status: {
        type: String,
        enum: ['trial', 'active', 'suspended', 'closed'],
        default: 'trial',
        required: true,
      },
      trialEndsAt: { type: Date, default: null },
    },
    { timestamps: true, collection: 'tenants', strict: 'throw' },
  );

  schema.index({ slug: 1 }, { unique: true, name: 'tenant_slug_unique' });

  return (
    (connection.models['Tenant'] as Model<TenantDoc> | undefined) ??
    connection.model<TenantDoc>('Tenant', schema)
  );
}

export function createBranchModel(connection: Connection): Model<BranchDoc> {
  const schema = new mongoose.Schema<BranchDoc>(
    {
      tenantId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Tenant',
        required: true,
      },
      name: { type: String, required: true, trim: true, maxlength: 150 },
      code: { type: String, required: true, uppercase: true, trim: true, maxlength: 30 },
      status: {
        type: String,
        enum: ['active', 'inactive'],
        default: 'active',
        required: true,
      },
      addressLine: { type: String, default: null, maxlength: 300 },
      city: { type: String, default: null, maxlength: 100 },
      province: { type: String, default: null, maxlength: 100 },
    },
    { timestamps: true, collection: 'branches', strict: 'throw' },
  );

  schema.index({ tenantId: 1, code: 1 }, { unique: true, name: 'branch_tenant_code_unique' });

  return (
    (connection.models['Branch'] as Model<BranchDoc> | undefined) ??
    connection.model<BranchDoc>('Branch', schema)
  );
}
