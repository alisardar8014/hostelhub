import { z } from 'zod';

export const PERMISSION_KEYS = [
  'rooms.read',
  'rooms.write',
  'residents.read',
  'residents.write',
  'admissions.read',
  'admissions.write',
  'fees.read',
  'fees.write',
  'payments.read',
  'payments.write',
  'visitors.read',
  'visitors.write',
  'complaints.read',
  'complaints.write',
  'maintenance.read',
  'maintenance.write',
] as const;

export const permissionKeySchema = z.enum(PERMISSION_KEYS);
export type PermissionKey = z.infer<typeof permissionKeySchema>;

export const STAFF_ROLES = ['manager', 'accountant', 'warden', 'custom'] as const;

export const staffRoleSchema = z.enum(STAFF_ROLES);
export type StaffRole = z.infer<typeof staffRoleSchema>;

/**
 * These are role defaults, not permanent grants.
 * Explicit deny overrides will take precedence in the API authorization layer.
 */
export const STAFF_ROLE_DEFAULTS: Record<StaffRole, readonly PermissionKey[]> = {
  manager: [
    'rooms.read',
    'rooms.write',
    'residents.read',
    'residents.write',
    'admissions.read',
    'admissions.write',
    'fees.read',
    'payments.read',
    'visitors.read',
    'visitors.write',
    'complaints.read',
    'complaints.write',
    'maintenance.read',
    'maintenance.write',
  ],
  accountant: [
    'residents.read',
    'admissions.read',
    'fees.read',
    'fees.write',
    'payments.read',
    'payments.write',
  ],
  warden: [
    'rooms.read',
    'rooms.write',
    'residents.read',
    'residents.write',
    'admissions.read',
    'admissions.write',
    'visitors.read',
    'visitors.write',
    'complaints.read',
    'complaints.write',
    'maintenance.read',
    'maintenance.write',
  ],
  custom: [],
};

export const permissionEffectSchema = z.enum(['allow', 'deny']);
export type PermissionEffect = z.infer<typeof permissionEffectSchema>;

export const permissionOverridesSchema = z.partialRecord(
  permissionKeySchema,
  permissionEffectSchema,
);
export type PermissionOverrides = z.infer<typeof permissionOverridesSchema>;
