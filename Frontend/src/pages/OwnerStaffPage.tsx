import { useCallback, useEffect, useState } from 'react';
import {
  PERMISSION_KEYS,
  STAFF_ROLE_DEFAULTS,
  STAFF_ROLES,
  ownerDashboardResponseSchema,
} from '@hostelhub/contracts';
import type { PermissionKey, StaffRole } from '@hostelhub/contracts';
import { z } from 'zod';
import { useAuth } from '../auth/AuthProvider';
import { apiClient } from '../api/instance';

const staffListSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      email: z.string(),
      phone: z.string().nullable(),
      role: z.enum(STAFF_ROLES),
      status: z.enum(['active', 'suspended', 'deactivated']),
      permissions: z.array(z.string()),
      permissionOverrides: z.record(z.string(), z.enum(['allow', 'deny'])),
      branchId: z.string(),
    }),
  ),
});
const invitationSchema = z.object({
  data: z.object({
    invitationId: z.string(),
    email: z.string(),
    expiresAt: z.string(),
    token: z.string(),
  }),
});
const mutationSchema = z.object({ data: z.object({ updated: z.literal(true) }) });
type StaffMember = z.infer<typeof staffListSchema>['data'][number];
type Overrides = Partial<Record<PermissionKey, 'allow' | 'deny'>>;
const labels: Record<PermissionKey, string> = {
  'rooms.read': 'View rooms',
  'rooms.write': 'Manage rooms',
  'residents.read': 'View residents',
  'residents.write': 'Manage residents',
  'admissions.read': 'View admissions',
  'admissions.write': 'Manage admissions',
  'fees.read': 'View fees',
  'fees.write': 'Manage fees',
  'payments.read': 'View payments',
  'payments.write': 'Manage payments',
  'visitors.read': 'View visitors',
  'visitors.write': 'Manage visitors',
  'complaints.read': 'View complaints',
  'complaints.write': 'Manage complaints',
  'maintenance.read': 'View maintenance',
  'maintenance.write': 'Manage maintenance',
};

export function OwnerStaffPage() {
  const { accessToken } = useAuth();
  const [branchId, setBranchId] = useState('');
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<StaffRole>('manager');
  const [overrides, setOverrides] = useState<Overrides>({});
  const [inviteUrl, setInviteUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError('');
    try {
      const results = await Promise.all([
        apiClient.get('/owner/dashboard', ownerDashboardResponseSchema, accessToken),
        apiClient.get('/owner/staff', staffListSchema, accessToken),
      ]);
      setBranchId(results[0].data.branch.id);
      setStaff(results[1].data);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load staff.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);
  useEffect(() => {
    void load();
  }, [load]);

  function setPermission(key: PermissionKey, value: string) {
    setOverrides((old) => {
      const next = { ...old };
      if (value === 'default') delete next[key];
      else next[key] = value as 'allow' | 'deny';
      return next;
    });
  }

  async function invite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || !branchId) {
      setError('Could not identify your hostel branch. Refresh and retry.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    setInviteUrl('');
    try {
      const result = await apiClient.post(
        '/owner/staff/invitations',
        invitationSchema,
        {
          email: email.trim(),
          name: name.trim(),
          ...(phone.trim() ? { phone: phone.trim() } : {}),
          branchId,
          role,
          permissionOverrides: overrides,
        },
        accessToken,
      );
      setInviteUrl(
        window.location.origin +
          '/staff-invitation/accept?token=' +
          encodeURIComponent(result.data.token),
      );
      setNotice(
        'Invitation created for ' +
          result.data.email +
          '. Share the private link below; it expires in 48 hours.',
      );
      setEmail('');
      setName('');
      setPhone('');
      setRole('manager');
      setOverrides({});
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create invitation.');
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(member: StaffMember) {
    if (!accessToken) return;
    const status = member.status === 'active' ? 'suspended' : 'active';
    setBusy(true);
    setError('');
    try {
      await apiClient.patch('/owner/staff/' + member.id + '/status', mutationSchema, accessToken, {
        status,
      });
      setNotice(member.email + ' is now ' + status + '.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update staff status.');
    } finally {
      setBusy(false);
    }
  }

  async function saveAccess(member: StaffMember, nextRole: StaffRole, nextOverrides: Overrides) {
    if (!accessToken) return;
    setBusy(true);
    setError('');
    try {
      await apiClient.patch('/owner/staff/' + member.id + '/access', mutationSchema, accessToken, {
        role: nextRole,
        permissionOverrides: nextOverrides,
      });
      setNotice('Permissions updated for ' + member.email + '.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update staff permissions.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="owner-staff-page">
      <div className="owner-staff-heading">
        <div>
          <span className="registration-eyebrow">TEAM & ACCESS CONTROL</span>
          <h1>Staff Management</h1>
          <p>Invite your team, assign predefined roles and configure custom permissions.</p>
        </div>
        <div className="owner-staff-count">
          <strong>{staff.length}</strong>
          <span>Staff accounts</span>
        </div>
      </div>
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="staff-notice" role="status">
          {notice}
        </div>
      )}
      {inviteUrl && (
        <div className="staff-invitation-link">
          <strong>One-time staff invitation link</strong>
          <input readOnly value={inviteUrl} onFocus={(event) => event.currentTarget.select()} />
          <small>Share privately with the invited staff member. Do not post publicly.</small>
        </div>
      )}
      <div className="owner-staff-grid">
        <form className="owner-staff-card" onSubmit={(event) => void invite(event)}>
          <div className="owner-staff-card-heading">
            <div>
              <h2>Invite a staff member</h2>
              <p>Invitation links expire after 48 hours and can only be used once.</p>
            </div>
          </div>
          <label htmlFor="staff-name">Full name</label>
          <input
            id="staff-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            minLength={2}
            maxLength={120}
            required
            placeholder="Staff member name"
          />
          <label htmlFor="staff-email">Email address</label>
          <input
            id="staff-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={254}
            required
            placeholder="name@example.com"
          />
          <label htmlFor="staff-phone">Phone (optional)</label>
          <input
            id="staff-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            minLength={7}
            maxLength={30}
            placeholder="03xx xxxxxxx"
          />
          <label htmlFor="staff-role">Predefined role</label>
          <select
            id="staff-role"
            value={role}
            onChange={(e) => {
              setRole(e.target.value as StaffRole);
              setOverrides({});
            }}
          >
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {r.charAt(0).toUpperCase() + r.slice(1)}
              </option>
            ))}
          </select>
          <div className="staff-permission-heading">
            <strong>Custom permission overrides</strong>
            <small>Default follows the selected role; allow/deny overrides it.</small>
          </div>
          <div className="staff-permission-grid">
            {PERMISSION_KEYS.map((key) => (
              <label className="staff-permission-row" key={key}>
                <span>
                  {labels[key]}
                  <small>{key}</small>
                </span>
                <select
                  aria-label={labels[key] + ' permission'}
                  value={overrides[key] ?? 'default'}
                  onChange={(e) => setPermission(key, e.target.value)}
                >
                  <option value="default">
                    Role default (
                    {STAFF_ROLE_DEFAULTS[role].includes(key) ? 'allowed' : 'not allowed'})
                  </option>
                  <option value="allow">Allow</option>
                  <option value="deny">Deny</option>
                </select>
              </label>
            ))}
          </div>
          <button className="login-submit" type="submit" disabled={busy || loading || !branchId}>
            {busy ? 'Processing...' : 'Create staff invitation'}
          </button>
        </form>
        <div className="owner-staff-card">
          <div className="owner-staff-card-heading">
            <div>
              <h2>Your staff</h2>
              <p>Manage accounts assigned to this branch.</p>
            </div>
            <button
              type="button"
              className="owner-staff-refresh"
              onClick={() => void load()}
              disabled={loading || busy}
            >
              Refresh
            </button>
          </div>
          {loading ? (
            <div className="staff-empty-state">Loading staff records...</div>
          ) : staff.length === 0 ? (
            <div className="staff-empty-state">
              No staff accounts yet. Create your first invitation.
            </div>
          ) : (
            <div className="staff-list">
              {staff.map((m) => (
                <StaffMemberRow
                  key={m.id}
                  member={m}
                  busy={busy}
                  onStatus={() => void changeStatus(m)}
                  onSave={(r, o) => void saveAccess(m, r, o)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function StaffMemberRow({
  member,
  busy,
  onStatus,
  onSave,
}: {
  member: StaffMember;
  busy: boolean;
  onStatus: () => void;
  onSave: (role: StaffRole, overrides: Overrides) => void;
}) {
  const [role, setRole] = useState<StaffRole>(member.role);
  const [overrides, setOverrides] = useState<Overrides>(member.permissionOverrides);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    setRole(member.role);
    setOverrides(member.permissionOverrides);
  }, [member.role, member.permissionOverrides]);
  return (
    <article className="staff-member-row">
      <div className="staff-member-top">
        <div>
          <strong>{member.email}</strong>
          <small>
            {member.phone || 'No phone provided'} · {member.role}
          </small>
        </div>
        <span className={'staff-status staff-status-' + member.status}>{member.status}</span>
      </div>
      <div className="staff-member-meta">
        <span>{member.permissions.length} effective permissions</span>
        <span>Branch ID ending {member.branchId.slice(-6)}</span>
      </div>
      {editing && (
        <div className="staff-edit-access">
          <label>
            Role
            <select value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <div className="staff-permission-grid">
            {PERMISSION_KEYS.map((key) => (
              <label className="staff-permission-row" key={key}>
                <span>
                  {labels[key]}
                  <small>{key}</small>
                </span>
                <select
                  value={overrides[key] ?? 'default'}
                  onChange={(e) =>
                    setOverrides((old) => {
                      const next = { ...old };
                      if (e.target.value === 'default') delete next[key];
                      else next[key] = e.target.value as 'allow' | 'deny';
                      return next;
                    })
                  }
                >
                  <option value="default">Role default</option>
                  <option value="allow">Allow</option>
                  <option value="deny">Deny</option>
                </select>
              </label>
            ))}
          </div>
          <div className="staff-row-actions">
            <button
              type="button"
              onClick={() => {
                onSave(role, overrides);
                setEditing(false);
              }}
              disabled={busy}
            >
              Save access
            </button>
            <button
              type="button"
              className="staff-secondary-button"
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      <div className="staff-row-actions">
        <button
          type="button"
          className="staff-secondary-button"
          onClick={() => setEditing((v) => !v)}
          disabled={busy}
        >
          {editing ? 'Close editor' : 'Edit role & permissions'}
        </button>
        {member.status !== 'deactivated' && (
          <button
            type="button"
            className="staff-secondary-button"
            onClick={onStatus}
            disabled={busy}
          >
            {member.status === 'active' ? 'Suspend access' : 'Reactivate'}
          </button>
        )}
      </div>
    </article>
  );
}
