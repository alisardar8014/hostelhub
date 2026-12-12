import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import {
  hostelListDataSchema,
  hostelRecordSchema,
  successEnvelopeSchema,
} from '@hostelhub/contracts';
import type { HostelRecord, HostelStatus, HostelType } from '@hostelhub/contracts';
import { apiClient } from '../../api/instance';
import { useAuth } from '../../auth/AuthProvider';

const listResponseSchema = successEnvelopeSchema(hostelListDataSchema);
const detailResponseSchema = successEnvelopeSchema(hostelRecordSchema);
const approvalResponseSchema = successEnvelopeSchema(
  z.object({
    hostelId: z.string(),
    tenantId: z.string(),
    branchId: z.string(),
    tenantName: z.string(),
    ownerEmail: z.string().email(),
    expiresAt: z.string(),
    emailStatus: z.enum(['sent', 'failed', 'not_configured']),
  }),
);

const ownerInvitationResponseSchema = successEnvelopeSchema(
  z.object({
    hostelId: z.string(),
    tenantId: z.string(),
    branchId: z.string(),
    tenantName: z.string(),
    ownerEmail: z.string().email(),
    expiresAt: z.string(),
    emailStatus: z.enum(['sent', 'failed', 'not_configured']),
    invitationToken: z.string().min(20),
  }),
);

const statusLabels: Record<HostelStatus, string> = {
  pending: 'Pending',
  active: 'Active',
  rejected: 'Rejected',
  suspended: 'Suspended',
};

const typeLabels: Record<HostelType, string> = {
  boys: 'Boys',
  girls: 'Girls',
  university: 'University',
  private_student: 'Private student',
  working_professionals: 'Working professionals',
  mixed: 'Mixed',
};

function errorMessage(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }

  return 'Something went wrong';
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function HostelManagement() {
  const { accessToken } = useAuth();

  const [items, setItems] = useState<HostelRecord[]>([]);
  const [selected, setSelected] = useState<HostelRecord | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [approvalEmailStatus, setApprovalEmailStatus] = useState<
    'sent' | 'failed' | 'not_configured' | null
  >(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [invitationLink, setInvitationLink] = useState('');
  const [invitationExpiry, setInvitationExpiry] = useState('');
  const [invitationEmailStatus, setInvitationEmailStatus] = useState<
    'sent' | 'failed' | 'not_configured' | null
  >(null);

  const loadHostels = useCallback(async () => {
    if (!accessToken) return;

    setLoading(true);
    setError('');

    const params = new URLSearchParams({
      page: String(page),
      limit: '20',
    });

    if (search.trim()) params.set('search', search.trim());
    if (status) params.set('status', status);
    if (type) params.set('type', type);

    try {
      const response = await apiClient.get(
        `/hostels?${params.toString()}`,
        listResponseSchema,
        accessToken,
      );

      setItems(response.data.items);
      setTotal(response.data.pagination.total);
      setPages(response.data.pagination.pages);
    } catch (requestError) {
      setError(errorMessage(requestError));
      setItems([]);
      setTotal(0);
      setPages(0);
    } finally {
      setLoading(false);
    }
  }, [accessToken, page, search, status, type]);

  useEffect(() => {
    void loadHostels();
  }, [loadHostels, refreshKey]);

  async function openDetails(hostel: HostelRecord) {
    if (!accessToken) return;

    setSelected(hostel);
    setDetailError('');
    setRejectionReason('');
    setApprovalEmailStatus(null);

    try {
      const response = await apiClient.get(
        `/hostels/${hostel._id}`,
        detailResponseSchema,
        accessToken,
      );
      setSelected(response.data);
    } catch (requestError) {
      setDetailError(errorMessage(requestError));
    }
  }

  async function performAction(action: 'approve' | 'reject' | 'suspend') {
    if (!accessToken || !selected) return;

    if (action === 'reject' && rejectionReason.trim().length < 5) {
      setDetailError('Please enter a rejection reason of at least 5 characters.');
      return;
    }

    setActionLoading(true);
    setDetailError('');
    setApprovalEmailStatus(null);

    try {
      if (action === 'approve') {
        const response = await apiClient.patch(
          `/hostels/${selected._id}/approve`,
          approvalResponseSchema,
          accessToken,
        );

        setSelected({ ...selected, status: 'active' });
        setApprovalEmailStatus(response.data.emailStatus);
      } else {
        const response = await apiClient.patch(
          `/hostels/${selected._id}/${action}`,
          detailResponseSchema,
          accessToken,
          action === 'reject' ? { reason: rejectionReason.trim() } : undefined,
        );

        setSelected(response.data);
      }

      setRejectionReason('');
      setRefreshKey((value) => value + 1);
    } catch (requestError) {
      setDetailError(errorMessage(requestError));
    } finally {
      setActionLoading(false);
    }
  }
  async function generateOwnerInvitation() {
    if (!accessToken || !selected) return;

    setActionLoading(true);
    setDetailError('');
    setInvitationLink('');

    try {
      const response = await apiClient.post(
        `/hostels/${selected._id}/owner-invitation`,
        ownerInvitationResponseSchema,
        {},
        accessToken,
      );

      const link = `${window.location.origin}/owner-invitation/accept?token=${encodeURIComponent(response.data.invitationToken)}`;

      setInvitationLink(link);
      setInvitationExpiry(response.data.expiresAt);
      setInvitationEmailStatus(response.data.emailStatus);
    } catch (requestError) {
      setDetailError(errorMessage(requestError));
    } finally {
      setActionLoading(false);
    }
  }

  async function copyInvitationLink() {
    if (!invitationLink) return;

    try {
      await navigator.clipboard.writeText(invitationLink);
      setDetailError('');
    } catch {
      setDetailError('Could not copy automatically. Select and copy the invitation link manually.');
    }
  }

  function changeFilter(setter: (value: string) => void, value: string) {
    setter(value);
    setPage(1);
    setSelected(null);
  }

  return (
    <section className="hostel-management">
      <div className="hostel-toolbar">
        <div>
          <h2>Registered hostels</h2>
          <p>Review and manage hostel registration requests.</p>
        </div>
        <button
          className="hostel-refresh-button"
          onClick={() => setRefreshKey((value) => value + 1)}
          disabled={loading}
        >
          Refresh
        </button>
      </div>

      <div className="hostel-stats">
        <div className="hostel-stat-card">
          <span>Total registrations</span>
          <strong>{total}</strong>
        </div>
        <div className="hostel-stat-card">
          <span>Current page</span>
          <strong>
            {page} / {Math.max(pages, 1)}
          </strong>
        </div>
      </div>

      <div className="hostel-filters">
        <input
          type="search"
          placeholder="Search hostel, owner, email or city..."
          value={search}
          onChange={(event) => changeFilter(setSearch, event.target.value)}
          aria-label="Search hostels"
        />

        <select
          value={status}
          onChange={(event) => changeFilter(setStatus, event.target.value)}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="active">Active</option>
          <option value="rejected">Rejected</option>
          <option value="suspended">Suspended</option>
        </select>

        <select
          value={type}
          onChange={(event) => changeFilter(setType, event.target.value)}
          aria-label="Filter by hostel type"
        >
          <option value="">All hostel types</option>
          {Object.entries(typeLabels).map(([value, label]) => (
            <option value={value} key={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="hostel-error" role="alert">
          {error}
          <button onClick={() => setRefreshKey((value) => value + 1)}>Try again</button>
        </div>
      )}

      <div className="hostel-layout">
        <div className="hostel-list-panel">
          {loading ? (
            <div className="hostel-message">Loading hostel registrations...</div>
          ) : items.length === 0 ? (
            <div className="hostel-message">
              <strong>No hostels found</strong>
              <span>There are no registrations matching these filters.</span>
            </div>
          ) : (
            <div className="hostel-table-wrap">
              <table className="hostel-table">
                <thead>
                  <tr>
                    <th>Hostel</th>
                    <th>Owner</th>
                    <th>City</th>
                    <th>Status</th>
                    <th>Registered</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((hostel) => (
                    <tr
                      key={hostel._id}
                      className={selected?._id === hostel._id ? 'selected' : ''}
                      onClick={() => void openDetails(hostel)}
                    >
                      <td>
                        <strong>{hostel.name}</strong>
                        <small>{typeLabels[hostel.type]}</small>
                      </td>
                      <td>
                        <strong>{hostel.ownerName}</strong>
                        <small>{hostel.ownerEmail}</small>
                      </td>
                      <td>{hostel.address.city}</td>
                      <td>
                        <span className={`hostel-status status-${hostel.status}`}>
                          {statusLabels[hostel.status]}
                        </span>
                      </td>
                      <td>{formatDate(hostel.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="hostel-pagination">
            <span>{total} registration(s)</span>
            <div>
              <button disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>
                Previous
              </button>
              <span>
                Page {page} of {Math.max(pages, 1)}
              </span>
              <button
                disabled={page >= pages || loading || pages === 0}
                onClick={() => setPage((value) => value + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </div>

        {selected && (
          <aside className="hostel-detail-panel">
            <div className="hostel-detail-heading">
              <div>
                <span className="eyebrow">HOSTEL DETAILS</span>
                <h3>{selected.name}</h3>
              </div>
              <button
                className="hostel-close-button"
                onClick={() => setSelected(null)}
                aria-label="Close hostel details"
              >
                Ã—
              </button>
            </div>

            <span className={`hostel-status status-${selected.status}`}>
              {statusLabels[selected.status]}
            </span>

            {approvalEmailStatus && (
              <div className="hostel-message" role="status">
                {approvalEmailStatus === 'sent' &&
                  'Hostel approved. Owner invitation email sent successfully.'}
                {approvalEmailStatus === 'failed' &&
                  'Hostel approved, but the invitation email could not be sent. Check Resend configuration.'}
                {approvalEmailStatus === 'not_configured' &&
                  'Hostel approved, but email delivery is not configured. Configure your Resend API key.'}
              </div>
            )}

            <div className="hostel-detail-group">
              <h4>Hostel information</h4>
              <p>
                <strong>Type:</strong> {typeLabels[selected.type]}
              </p>
              <p>
                <strong>Capacity:</strong> {selected.totalCapacity} residents
              </p>
              <p>
                <strong>Registered:</strong> {formatDate(selected.createdAt)}
              </p>
            </div>

            <div className="hostel-detail-group">
              <h4>Owner information</h4>
              <p>
                <strong>Full name:</strong> {selected.ownerName}
              </p>
              <p>
                <strong>Father's name:</strong> {selected.ownerFatherName || 'â€”'}
              </p>
              <p>
                <strong>CNIC:</strong> {selected.ownerCnicMasked || 'Not provided'}
              </p>
              <p>
                <strong>Nationality:</strong> {selected.ownerNationality || 'â€”'}
              </p>
              <p>
                <strong>Email:</strong> {selected.ownerEmail}
              </p>
              <p>
                <strong>Mobile:</strong> {selected.ownerPhone}
              </p>
              <p>
                <strong>WhatsApp:</strong> {selected.ownerWhatsApp || 'â€”'}
              </p>
              <p>
                <strong>Alternate contact:</strong> {selected.ownerAlternatePhone || 'â€”'}
              </p>
              <p>
                <strong>Occupation:</strong> {selected.ownerOccupation || 'â€”'}
              </p>
              <p>
                <strong>Residential address:</strong> {selected.ownerResidentialAddress || 'â€”'}
              </p>
            </div>

            {(selected.emergencyContactName ||
              selected.emergencyContactPhone ||
              selected.emergencyContactRelationship) && (
              <div className="hostel-detail-group">
                <h4>Emergency contact</h4>
                <p>
                  <strong>Name:</strong> {selected.emergencyContactName || 'â€”'}
                </p>
                <p>
                  <strong>Phone:</strong> {selected.emergencyContactPhone || 'â€”'}
                </p>
                <p>
                  <strong>Relationship:</strong> {selected.emergencyContactRelationship || 'â€”'}
                </p>
              </div>
            )}

            <div className="hostel-detail-group">
              <h4>Address</h4>
              <p>{selected.address.addressLine}</p>
              <p>
                {selected.address.city}, {selected.address.province}
              </p>
              {selected.address.postalCode && <p>{selected.address.postalCode}</p>}
            </div>

            {selected.rejectionReason && (
              <div className="hostel-detail-group">
                <h4>Rejection reason</h4>
                <p>{selected.rejectionReason}</p>
              </div>
            )}

            {detailError && (
              <div className="hostel-error" role="alert">
                {detailError}
              </div>
            )}

            {selected.status === 'pending' && (
              <div className="hostel-actions">
                <button
                  className="hostel-action-approve"
                  disabled={actionLoading}
                  onClick={() => void performAction('approve')}
                >
                  {actionLoading ? 'Please wait...' : 'Approve hostel'}
                </button>

                <label htmlFor="rejection-reason">Rejection reason</label>
                <textarea
                  id="rejection-reason"
                  value={rejectionReason}
                  onChange={(event) => setRejectionReason(event.target.value)}
                  placeholder="Explain why this registration is being rejected..."
                  rows={3}
                  maxLength={500}
                />
                <button
                  className="hostel-action-reject"
                  disabled={actionLoading || rejectionReason.trim().length < 5}
                  onClick={() => void performAction('reject')}
                >
                  Reject registration
                </button>
              </div>
            )}

            {selected.status === 'active' && (
              <>
                <div className="hostel-actions">
                  <h4>Owner account invitation</h4>
                  <button
                    className="hostel-action-approve"
                    disabled={actionLoading}
                    onClick={() => void generateOwnerInvitation()}
                  >
                    {actionLoading ? 'Please wait...' : 'Generate / Resend Invitation'}
                  </button>

                  {invitationLink && (
                    <>
                      <label htmlFor="owner-invitation-link">Owner invitation link</label>
                      <input
                        id="owner-invitation-link"
                        type="text"
                        value={invitationLink}
                        readOnly
                        onFocus={(event) => event.currentTarget.select()}
                      />
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => void copyInvitationLink()}
                      >
                        Copy Invitation Link
                      </button>
                      <p>
                        <strong>Expires:</strong> {formatDate(invitationExpiry)}
                      </p>
                      {invitationEmailStatus === 'sent' && (
                        <p role="status">Invitation email sent successfully.</p>
                      )}
                      {invitationEmailStatus === 'failed' && (
                        <p role="status">
                          Link generated, but email delivery failed. Copy and share the link
                          manually.
                        </p>
                      )}
                      {invitationEmailStatus === 'not_configured' && (
                        <p role="status">
                          Email is not configured. Copy and share the link manually.
                        </p>
                      )}
                    </>
                  )}
                </div>

                <div className="hostel-actions">
                  <button
                    className="hostel-action-reject"
                    disabled={actionLoading}
                    onClick={() => {
                      if (window.confirm('Are you sure you want to suspend this hostel?')) {
                        void performAction('suspend');
                      }
                    }}
                  >
                    {actionLoading ? 'Please wait...' : 'Suspend hostel'}
                  </button>
                </div>
              </>
            )}
          </aside>
        )}
      </div>
    </section>
  );
}
