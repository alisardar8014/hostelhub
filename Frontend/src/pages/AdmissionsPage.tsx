import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  admissionListResponseSchema,
  admissionResponseSchema,
  residentListResponseSchema,
  roomListResponseSchema,
  bedListResponseSchema,
  successEnvelopeSchema,
  createStudentInvitationResponseSchema,
} from '@hostelhub/contracts';
import type { AdmissionRecord, ResidentRecord, RoomRecord, BedRecord } from '@hostelhub/contracts';
import { apiClient } from '../api/instance';
import { useAuth } from '../auth/AuthProvider';

function readable(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function messageOf(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  )
    return error.message;

  return 'Something went wrong. Please try again.';
}

function today(): string {
  const date = new Date();
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}
function normalizeWhatsApp(value: string | null | undefined): string | null {
  const digits = (value ?? '').replace(/\D/g, '');

  if (/^03\d{9}$/.test(digits)) {
    return `92${digits.slice(1)}`;
  }

  if (/^923\d{9}$/.test(digits)) {
    return digits;
  }

  if (/^00923\d{9}$/.test(digits)) {
    return digits.slice(2);
  }

  return null;
}

const studentInvitationEnvelopeSchema = successEnvelopeSchema(
  createStudentInvitationResponseSchema,
);

type ActivationShare = {
  admissionId: string;
  residentName: string;
  email: string;
  link: string;
  expiresAt: Date;
  whatsappUrl: string | null;
};

export function AdmissionsPage() {
  const { user, accessToken, logout } = useAuth();

  const [admissions, setAdmissions] = useState<AdmissionRecord[]>([]);
  const [residents, setResidents] = useState<ResidentRecord[]>([]);
  const [rooms, setRooms] = useState<RoomRecord[]>([]);
  const [beds, setBeds] = useState<BedRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [activationShare, setActivationShare] = useState<ActivationShare | null>(null);

  const [form, setForm] = useState({
    residentId: '',
    bedId: '',
    admissionDate: today(),
    expectedCheckoutDate: '',
    notes: '',
  });

  const loadData = useCallback(async () => {
    if (!accessToken) {
      setError('Your session is not ready. Please sign in again.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const [admissionResult, residentResult, roomResult] = await Promise.all([
        apiClient.get('/admissions', admissionListResponseSchema, accessToken),
        apiClient.get('/residents', residentListResponseSchema, accessToken),
        apiClient.get('/owner/rooms', roomListResponseSchema, accessToken),
      ]);

      const roomRecords = roomResult.data.items;
      const bedResults = await Promise.all(
        roomRecords.map((room) =>
          apiClient.get(`/owner/rooms/${room._id}/beds`, bedListResponseSchema, accessToken),
        ),
      );

      setAdmissions(admissionResult.data.items);
      setResidents(residentResult.data.items);
      setRooms(roomRecords);
      setBeds(bedResults.flatMap((result) => result.data.items));
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const residentById = useMemo(
    () => new Map(residents.map((resident) => [resident._id, resident])),
    [residents],
  );

  const bedById = useMemo(() => new Map(beds.map((bed) => [bed._id, bed])), [beds]);

  const roomById = useMemo(() => new Map(rooms.map((room) => [room._id, room])), [rooms]);

  const allocatedBedIds = useMemo(
    () =>
      new Set(
        admissions
          .filter((admission) => admission.status === 'pending' || admission.status === 'active')
          .map((admission) => admission.bedId),
      ),
    [admissions],
  );

  const allocatedResidentIds = useMemo(
    () =>
      new Set(
        admissions
          .filter((admission) => admission.status === 'pending' || admission.status === 'active')
          .map((admission) => admission.residentId),
      ),
    [admissions],
  );

  const availableResidents = residents.filter(
    (resident) => resident.status === 'active' && !allocatedResidentIds.has(resident._id),
  );

  const availableBeds = beds.filter(
    (bed) => bed.status === 'available' && !allocatedBedIds.has(bed._id),
  );

  const activeCount = admissions.filter((item) => item.status === 'active').length;
  const pendingCount = admissions.filter((item) => item.status === 'pending').length;
  const completedCount = admissions.filter((item) => item.status === 'completed').length;
  async function generateActivationLink(admission: AdmissionRecord) {
    if (!accessToken) {
      throw new Error('Your session is not ready. Please sign in again.');
    }

    const resident = residentById.get(admission.residentId);

    if (!resident) {
      throw new Error('Resident record could not be found.');
    }

    if (!resident.email) {
      throw new Error(
        'This resident does not have an email address. Add the resident email before generating an activation link.',
      );
    }

    const response = await apiClient.post(
      `/residents/${resident._id}/student-invitation`,
      studentInvitationEnvelopeSchema,
      {},
      accessToken,
    );

    const link = `${window.location.origin}/student-invitation/accept?token=${encodeURIComponent(response.data.token)}`;

    const whatsappNumber = normalizeWhatsApp(resident.whatsapp);

    const message = [
      `Hello ${resident.fullName},`,
      '',
      'Your HostelHub student account is ready for activation.',
      'Please open the following link and set your password:',
      link,
      '',
      'This activation link expires in 48 hours.',
      'After activation, you can log in to your student portal.',
    ].join('\n');

    const whatsappUrl = whatsappNumber
      ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`
      : null;

    setActivationShare({
      admissionId: admission._id,
      residentName: resident.fullName,
      email: response.data.email,
      link,
      expiresAt: response.data.expiresAt,
      whatsappUrl,
    });
  }
  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken) return;

    if (!form.residentId || !form.bedId) {
      setError('Select a resident and an available bed.');
      return;
    }

    if (form.expectedCheckoutDate && form.expectedCheckoutDate < form.admissionDate) {
      setError('Expected checkout date cannot be before the admission date.');
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');

    try {
      await apiClient.post(
        '/admissions',
        admissionResponseSchema,
        {
          residentId: form.residentId,
          bedId: form.bedId,
          admissionDate: form.admissionDate,
          expectedCheckoutDate: form.expectedCheckoutDate || null,
          notes: form.notes.trim() || null,
        },
        accessToken,
      );

      setForm({
        residentId: '',
        bedId: '',
        admissionDate: today(),
        expectedCheckoutDate: '',
        notes: '',
      });
      setNotice('Admission created successfully. Check the resident in when ready.');
      await loadData();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setSaving(false);
    }
  }

  async function runAction(
    admission: AdmissionRecord,
    action: 'check-in' | 'check-out' | 'cancel',
  ) {
    if (!accessToken) return;

    const labels = {
      'check-in': 'check in this resident',
      'check-out': 'check out this resident',
      cancel: 'cancel this admission',
    };

    if (!window.confirm(`Are you sure you want to ${labels[action]}?`)) return;

    setSaving(true);
    setError('');
    setNotice('');

    try {
      await apiClient.post(
        `/admissions/${admission._id}/${action}`,
        admissionResponseSchema,
        {},
        accessToken,
      );

      if (action === 'check-in') {
        setNotice('Resident checked in successfully.');

        try {
          await generateActivationLink(admission);
          setNotice('Resident checked in and student activation link generated successfully.');
        } catch (cause) {
          setError(
            `Resident was checked in successfully, but the activation link could not be generated: ${messageOf(cause)}`,
          );
        }
      } else {
        if (action === 'check-out') {
          setActivationShare((current) =>
            current?.admissionId === admission._id ? null : current,
          );
        }

        setNotice(
          `Admission ${action === 'check-out' ? 'checked out' : 'cancelled'} successfully.`,
        );
      }

      await loadData();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setSaving(false);
    }
  }
  async function copyActivationLink() {
    if (!activationShare) return;

    try {
      await navigator.clipboard.writeText(activationShare.link);
      setNotice('Student activation link copied successfully.');
      setError('');
    } catch {
      setError('Could not copy the link. Please copy it manually.');
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
    } catch {
      setError('Your local session was closed, but server sign-out could not be confirmed.');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <main className="owner-workspace">
      <header className="owner-workspace-header">
        <div className="owner-workspace-brand">
          <span className="registration-brand-mark">H</span>
          <span>
            HostelHub <small>OWNER WORKSPACE</small>
          </span>
        </div>
        <div className="owner-workspace-account">
          <span>{user?.email}</span>
          <button type="button" onClick={() => void handleLogout()} disabled={loggingOut}>
            {loggingOut ? 'Signing out...' : 'Sign out'}
          </button>
        </div>
      </header>

      <section className="owner-dashboard-content rooms-page">
        <div className="rooms-topline">
          <div>
            <Link to="/owner" className="rooms-back-link">
              ← Owner dashboard
            </Link>
            <span className="registration-eyebrow">HOSTEL MANAGEMENT</span>
            <h1>Admissions</h1>
            <p>Register residents into beds, manage check-ins, and record check-outs.</p>
          </div>
          <button
            type="button"
            className="owner-dashboard-refresh"
            onClick={() => void loadData()}
            disabled={loading}
          >
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>

        <div className="rooms-stat-grid">
          <article className="rooms-stat-card">
            <span>TOTAL ADMISSIONS</span>
            <strong>{admissions.length}</strong>
          </article>
          <article className="rooms-stat-card">
            <span>PENDING CHECK-IN</span>
            <strong>{pendingCount}</strong>
          </article>
          <article className="rooms-stat-card">
            <span>CURRENT RESIDENTS</span>
            <strong>{activeCount}</strong>
          </article>
          <article className="rooms-stat-card">
            <span>COMPLETED</span>
            <strong>{completedCount}</strong>
          </article>
        </div>

        {error && (
          <div className="rooms-alert rooms-alert-error" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="rooms-alert rooms-alert-success" role="status">
            {notice}
          </div>
        )}

        <section className="rooms-panel admissions-create-panel">
          <div className="rooms-panel-heading">
            <div>
              <span className="registration-eyebrow">NEW ADMISSION</span>
              <h2>Register a resident</h2>
              <p>Create a pending admission, then check the resident in.</p>
            </div>
          </div>

          {availableResidents.length === 0 && (
            <p className="admissions-hint">
              No unallocated active residents are available. Add or activate a resident first.
            </p>
          )}
          {availableBeds.length === 0 && (
            <p className="admissions-hint">
              No unallocated available beds found. Create beds or complete/cancel existing
              admissions.
            </p>
          )}

          <form
            className="rooms-form admissions-form"
            onSubmit={(event) => void handleCreate(event)}
          >
            <label>
              Resident *
              <select
                required
                value={form.residentId}
                onChange={(event) => setForm({ ...form, residentId: event.target.value })}
              >
                <option value="">Select resident</option>
                {availableResidents.map((resident) => (
                  <option key={resident._id} value={resident._id}>
                    {resident.fullName} — {resident.phone}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Available bed *
              <select
                required
                value={form.bedId}
                onChange={(event) => setForm({ ...form, bedId: event.target.value })}
              >
                <option value="">Select bed</option>
                {availableBeds.map((bed) => {
                  const room = roomById.get(bed.roomId);
                  return (
                    <option key={bed._id} value={bed._id}>
                      Room {room?.roomNumber ?? '—'} / Bed {bed.bedNumber}
                    </option>
                  );
                })}
              </select>
            </label>

            <label>
              Admission date *
              <input
                type="date"
                required
                value={form.admissionDate}
                onChange={(event) => setForm({ ...form, admissionDate: event.target.value })}
              />
            </label>

            <label>
              Expected checkout
              <input
                type="date"
                min={form.admissionDate}
                value={form.expectedCheckoutDate}
                onChange={(event) => setForm({ ...form, expectedCheckoutDate: event.target.value })}
              />
            </label>

            <label className="admissions-notes">
              Notes
              <textarea
                rows={3}
                maxLength={1000}
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
                placeholder="Optional admission notes"
              />
            </label>

            <button
              className="rooms-primary-button"
              type="submit"
              disabled={saving || availableResidents.length === 0 || availableBeds.length === 0}
            >
              {saving ? 'Saving...' : 'Create admission'}
            </button>
          </form>
        </section>

        <section className="rooms-panel admissions-list-panel">
          <div className="rooms-panel-heading">
            <div>
              <span className="registration-eyebrow">ADMISSION RECORDS</span>
              <h2>Admission history</h2>
            </div>
            <span className="rooms-count">{admissions.length} records</span>
          </div>

          {loading ? (
            <div className="rooms-empty">Loading admissions...</div>
          ) : admissions.length === 0 ? (
            <div className="rooms-empty">
              <strong>No admissions yet</strong>
              <p>Create the first admission using the form above.</p>
            </div>
          ) : (
            <div className="rooms-table-wrap">
              <table className="rooms-table">
                <thead>
                  <tr>
                    <th>Resident</th>
                    <th>Room / Bed</th>
                    <th>Admission date</th>
                    <th>Expected checkout</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {admissions.map((admission) => {
                    const resident = residentById.get(admission.residentId);
                    const bed = bedById.get(admission.bedId);
                    const room = bed ? roomById.get(bed.roomId) : undefined;

                    return (
                      <tr key={admission._id}>
                        <td>
                          <strong>{resident?.fullName ?? 'Resident record'}</strong>
                          <small>{resident?.phone ?? admission.residentId}</small>
                        </td>
                        <td>
                          {room ? `Room ${room.roomNumber}` : 'Room'} / {bed?.bedNumber ?? 'Bed'}
                        </td>
                        <td>{new Date(admission.admissionDate).toLocaleDateString()}</td>
                        <td>
                          {admission.expectedCheckoutDate
                            ? new Date(admission.expectedCheckoutDate).toLocaleDateString()
                            : 'Not set'}
                        </td>
                        <td>
                          <span className={`rooms-status rooms-status-${admission.status}`}>
                            {readable(admission.status)}
                          </span>
                        </td>
                        <td>
                          <div className="rooms-row-actions admissions-actions">
                            {admission.status === 'pending' && (
                              <>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void runAction(admission, 'check-in')}
                                >
                                  Check in
                                </button>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void runAction(admission, 'cancel')}
                                >
                                  Cancel
                                </button>
                              </>
                            )}
                            {admission.status === 'active' && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void runAction(admission, 'check-out')}
                              >
                                Check out
                              </button>
                            )}
                            {(admission.status === 'completed' ||
                              admission.status === 'cancelled') && (
                              <span className="admissions-finished">No actions</span>
                            )}
                          </div>
                          {admission.status === 'active' && (
                            <div className="rooms-row-actions admissions-actions">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => {
                                  setSaving(true);
                                  setError('');
                                  setNotice('');

                                  void generateActivationLink(admission)
                                    .then(() => {
                                      setNotice(
                                        'A new student activation link has been generated.',
                                      );
                                    })
                                    .catch((cause: unknown) => {
                                      setError(messageOf(cause));
                                    })
                                    .finally(() => {
                                      setSaving(false);
                                    });
                                }}
                              >
                                Generate / Regenerate Link
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {activationShare && (
            <div className="rooms-panel" style={{ marginTop: '20px' }}>
              <div className="rooms-panel-heading">
                <div>
                  <span className="registration-eyebrow">STUDENT ACCOUNT ACTIVATION</span>
                  <h2>Activation link ready</h2>
                  <p>Share this link with {activationShare.residentName}.</p>
                </div>
              </div>

              <p>
                <strong>Student email:</strong> {activationShare.email}
              </p>

              <p>
                <strong>Link expires:</strong> {activationShare.expiresAt.toLocaleString()}
              </p>

              <input
                type="text"
                readOnly
                value={activationShare.link}
                aria-label="Student activation link"
                style={{ width: '100%', marginBottom: '12px' }}
                onFocus={(event) => event.currentTarget.select()}
              />

              <div className="rooms-row-actions">
                <button type="button" onClick={() => void copyActivationLink()}>
                  Copy Link
                </button>

                {activationShare.whatsappUrl ? (
                  <a
                    href={activationShare.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rooms-primary-button"
                  >
                    Open WhatsApp
                  </a>
                ) : (
                  <span className="admissions-hint">
                    WhatsApp number is missing or invalid. Copy the link and share it manually.
                  </span>
                )}
              </div>

              <p className="admissions-hint">
                WhatsApp will open with a prepared message. You must press Send yourself. Generating
                another link invalidates the previous unused invitation.
              </p>
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
