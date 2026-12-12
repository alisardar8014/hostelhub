import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  bedListResponseSchema,
  bedResponseSchema,
  roomListResponseSchema,
  roomResponseSchema,
} from '@hostelhub/contracts';
import type { BedRecord, RoomRecord } from '@hostelhub/contracts';
import { apiClient } from '../api/instance';
import { useAuth } from '../auth/AuthProvider';

const roomTypes: RoomRecord['roomType'][] = ['single', 'double', 'triple', 'dormitory'];

function readable(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function messageOf(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }

  return 'Something went wrong. Please try again.';
}

export function RoomsPage() {
  const { user, accessToken, logout } = useAuth();

  const [rooms, setRooms] = useState<RoomRecord[]>([]);
  const [beds, setBeds] = useState<BedRecord[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [loading, setLoading] = useState(true);
  const [bedsLoading, setBedsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);

  const [roomForm, setRoomForm] = useState({
    roomNumber: '',
    floor: '',
    roomType: 'single' as RoomRecord['roomType'],
    capacity: '1',
  });

  const [editingRoom, setEditingRoom] = useState<RoomRecord | null>(null);
  const [editForm, setEditForm] = useState({
    roomNumber: '',
    floor: '',
    roomType: 'single' as RoomRecord['roomType'],
    capacity: '1',
    status: 'active' as RoomRecord['status'],
  });

  const [bedNumber, setBedNumber] = useState('');

  const selectedRoom = rooms.find((room) => room._id === selectedRoomId) ?? null;

  const loadRooms = useCallback(async () => {
    if (!accessToken) {
      setError('Your session is not ready. Please sign in again.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await apiClient.get('/owner/rooms', roomListResponseSchema, accessToken);
      setRooms(response.data.items);
    } catch (cause) {
      setError(messageOf(cause));
      setRooms([]);
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  const loadBeds = useCallback(
    async (roomId: string) => {
      if (!accessToken) return;

      setBedsLoading(true);
      setError('');

      try {
        const response = await apiClient.get(
          `/owner/rooms/${roomId}/beds`,
          bedListResponseSchema,
          accessToken,
        );
        setBeds(response.data.items);
      } catch (cause) {
        setBeds([]);
        setError(messageOf(cause));
      } finally {
        setBedsLoading(false);
      }
    },
    [accessToken],
  );

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  async function handleCreateRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken) return;

    const capacity = Number(roomForm.capacity);

    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 20) {
      setError('Room capacity must be a whole number between 1 and 20.');
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');

    try {
      await apiClient.post(
        '/owner/rooms',
        roomResponseSchema,
        {
          roomNumber: roomForm.roomNumber.trim(),
          ...(roomForm.floor.trim() ? { floor: roomForm.floor.trim() } : {}),
          roomType: roomForm.roomType,
          capacity,
        },
        accessToken,
      );

      setRoomForm({
        roomNumber: '',
        floor: '',
        roomType: 'single',
        capacity: '1',
      });
      setNotice('Room created successfully.');
      await loadRooms();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setSaving(false);
    }
  }

  function beginEdit(room: RoomRecord) {
    setEditingRoom(room);
    setEditForm({
      roomNumber: room.roomNumber,
      floor: room.floor ?? '',
      roomType: room.roomType,
      capacity: String(room.capacity),
      status: room.status,
    });
    setError('');
    setNotice('');
  }

  async function handleUpdateRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || !editingRoom) return;

    const capacity = Number(editForm.capacity);

    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 20) {
      setError('Room capacity must be a whole number between 1 and 20.');
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');

    try {
      await apiClient.patch(`/owner/rooms/${editingRoom._id}`, roomResponseSchema, accessToken, {
        roomNumber: editForm.roomNumber.trim(),
        floor: editForm.floor.trim() || null,
        roomType: editForm.roomType,
        capacity,
        status: editForm.status,
      });

      setEditingRoom(null);
      setNotice('Room updated successfully.');
      await loadRooms();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateBed(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || !selectedRoom) return;

    setSaving(true);
    setError('');
    setNotice('');

    try {
      await apiClient.post(
        `/owner/rooms/${selectedRoom._id}/beds`,
        bedResponseSchema,
        { bedNumber: bedNumber.trim() },
        accessToken,
      );

      setBedNumber('');
      setNotice('Bed added successfully.');
      await loadBeds(selectedRoom._id);
      await loadRooms();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setSaving(false);
    }
  }

  async function toggleBedStatus(bed: BedRecord) {
    if (!accessToken) return;

    setSaving(true);
    setError('');
    setNotice('');

    const nextStatus = bed.status === 'available' ? 'maintenance' : 'available';

    try {
      await apiClient.patch(`/owner/beds/${bed._id}`, bedResponseSchema, accessToken, {
        status: nextStatus,
      });

      setNotice(`Bed ${bed.bedNumber} marked ${readable(nextStatus).toLowerCase()}.`);

      if (selectedRoomId) {
        await loadBeds(selectedRoomId);
      }
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setSaving(false);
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
            <h1>Rooms & Beds</h1>
            <p>Manage your hostel rooms, capacities, and individual beds.</p>
          </div>
          <button
            type="button"
            className="owner-dashboard-refresh"
            onClick={() => void loadRooms()}
            disabled={loading}
          >
            {loading ? 'Loading...' : 'Refresh rooms'}
          </button>
        </div>

        <div className="rooms-stat-grid">
          <article className="rooms-stat-card">
            <span>TOTAL ROOMS</span>
            <strong>{rooms.length}</strong>
          </article>
          <article className="rooms-stat-card">
            <span>TOTAL CAPACITY</span>
            <strong>{rooms.reduce((sum, room) => sum + room.capacity, 0)}</strong>
          </article>
          <article className="rooms-stat-card">
            <span>BEDS CREATED</span>
            <strong>{rooms.reduce((sum, room) => sum + room.bedCount, 0)}</strong>
          </article>
          <article className="rooms-stat-card">
            <span>ACTIVE ROOMS</span>
            <strong>{rooms.filter((room) => room.status === 'active').length}</strong>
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

        <div className="rooms-layout-grid">
          <section className="rooms-panel">
            <div className="rooms-panel-heading">
              <div>
                <span className="registration-eyebrow">NEW ROOM</span>
                <h2>Add a room</h2>
              </div>
            </div>

            <form className="rooms-form" onSubmit={(event) => void handleCreateRoom(event)}>
              <label>
                Room number *
                <input
                  required
                  maxLength={30}
                  value={roomForm.roomNumber}
                  onChange={(event) => setRoomForm({ ...roomForm, roomNumber: event.target.value })}
                  placeholder="e.g. 101"
                />
              </label>

              <label>
                Floor
                <input
                  maxLength={50}
                  value={roomForm.floor}
                  onChange={(event) => setRoomForm({ ...roomForm, floor: event.target.value })}
                  placeholder="e.g. Ground floor"
                />
              </label>

              <label>
                Room type *
                <select
                  value={roomForm.roomType}
                  onChange={(event) =>
                    setRoomForm({
                      ...roomForm,
                      roomType: event.target.value as RoomRecord['roomType'],
                    })
                  }
                >
                  {roomTypes.map((type) => (
                    <option key={type} value={type}>
                      {readable(type)}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Capacity *
                <input
                  required
                  type="number"
                  min="1"
                  max="20"
                  step="1"
                  value={roomForm.capacity}
                  onChange={(event) => setRoomForm({ ...roomForm, capacity: event.target.value })}
                />
              </label>

              <button className="rooms-primary-button" type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Create room'}
              </button>
            </form>
          </section>

          <section className="rooms-panel rooms-list-panel">
            <div className="rooms-panel-heading">
              <div>
                <span className="registration-eyebrow">ROOM DIRECTORY</span>
                <h2>Your rooms</h2>
              </div>
              <span className="rooms-count">{rooms.length} rooms</span>
            </div>

            {loading ? (
              <div className="rooms-empty">Loading rooms...</div>
            ) : rooms.length === 0 ? (
              <div className="rooms-empty">
                <strong>No rooms created yet</strong>
                <p>Use the form to add your first hostel room.</p>
              </div>
            ) : (
              <div className="rooms-table-wrap">
                <table className="rooms-table">
                  <thead>
                    <tr>
                      <th>Room</th>
                      <th>Type / Floor</th>
                      <th>Capacity</th>
                      <th>Beds</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rooms.map((room) => (
                      <tr key={room._id}>
                        <td>
                          <strong>{room.roomNumber}</strong>
                        </td>
                        <td>
                          {readable(room.roomType)}
                          <small>{room.floor || 'Floor not set'}</small>
                        </td>
                        <td>{room.capacity}</td>
                        <td>{room.bedCount}</td>
                        <td>
                          <span className={`rooms-status rooms-status-${room.status}`}>
                            {readable(room.status)}
                          </span>
                        </td>
                        <td>
                          <div className="rooms-row-actions">
                            <button type="button" onClick={() => beginEdit(room)}>
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedRoomId(room._id);
                                void loadBeds(room._id);
                                setError('');
                                setNotice('');
                              }}
                            >
                              Beds
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {editingRoom && (
          <section className="rooms-panel rooms-edit-panel">
            <div className="rooms-panel-heading">
              <div>
                <span className="registration-eyebrow">UPDATE ROOM</span>
                <h2>Edit room {editingRoom.roomNumber}</h2>
              </div>
              <button
                type="button"
                className="rooms-cancel-button"
                onClick={() => setEditingRoom(null)}
              >
                Cancel
              </button>
            </div>

            <form
              className="rooms-form rooms-edit-form"
              onSubmit={(event) => void handleUpdateRoom(event)}
            >
              <label>
                Room number *
                <input
                  required
                  maxLength={30}
                  value={editForm.roomNumber}
                  onChange={(event) => setEditForm({ ...editForm, roomNumber: event.target.value })}
                />
              </label>

              <label>
                Floor
                <input
                  maxLength={50}
                  value={editForm.floor}
                  onChange={(event) => setEditForm({ ...editForm, floor: event.target.value })}
                />
              </label>

              <label>
                Room type
                <select
                  value={editForm.roomType}
                  onChange={(event) =>
                    setEditForm({
                      ...editForm,
                      roomType: event.target.value as RoomRecord['roomType'],
                    })
                  }
                >
                  {roomTypes.map((type) => (
                    <option key={type} value={type}>
                      {readable(type)}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Capacity
                <input
                  required
                  type="number"
                  min="1"
                  max="20"
                  step="1"
                  value={editForm.capacity}
                  onChange={(event) => setEditForm({ ...editForm, capacity: event.target.value })}
                />
              </label>

              <label>
                Room status
                <select
                  value={editForm.status}
                  onChange={(event) =>
                    setEditForm({
                      ...editForm,
                      status: event.target.value as RoomRecord['status'],
                    })
                  }
                >
                  <option value="active">Active</option>
                  <option value="maintenance">Maintenance</option>
                </select>
              </label>

              <button className="rooms-primary-button" type="submit" disabled={saving}>
                {saving ? 'Updating...' : 'Save room changes'}
              </button>
            </form>
          </section>
        )}

        {selectedRoom && (
          <section className="rooms-panel rooms-beds-panel">
            <div className="rooms-panel-heading">
              <div>
                <span className="registration-eyebrow">BED MANAGEMENT</span>
                <h2>Beds in room {selectedRoom.roomNumber}</h2>
                <p>
                  {selectedRoom.bedCount} created out of {selectedRoom.capacity} capacity
                </p>
              </div>
              <button
                type="button"
                className="rooms-cancel-button"
                onClick={() => {
                  setSelectedRoomId('');
                  setBeds([]);
                }}
              >
                Close
              </button>
            </div>

            <form className="rooms-bed-form" onSubmit={(event) => void handleCreateBed(event)}>
              <label>
                New bed number
                <input
                  required
                  maxLength={30}
                  value={bedNumber}
                  onChange={(event) => setBedNumber(event.target.value)}
                  placeholder="e.g. 101-A"
                />
              </label>
              <button className="rooms-primary-button" type="submit" disabled={saving}>
                {saving ? 'Adding...' : 'Add bed'}
              </button>
            </form>

            {bedsLoading ? (
              <div className="rooms-empty">Loading beds...</div>
            ) : beds.length === 0 ? (
              <div className="rooms-empty">No beds have been created for this room yet.</div>
            ) : (
              <div className="rooms-bed-grid">
                {beds.map((bed) => (
                  <article className="rooms-bed-card" key={bed._id}>
                    <div>
                      <strong>{bed.bedNumber}</strong>
                      <span className={`rooms-status rooms-status-${bed.status}`}>
                        {readable(bed.status)}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void toggleBedStatus(bed)}
                    >
                      Mark {bed.status === 'available' ? 'maintenance' : 'available'}
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </section>
    </main>
  );
}
