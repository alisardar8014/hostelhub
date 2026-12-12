import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { residentListResponseSchema, residentResponseSchema } from '@hostelhub/contracts';
import type { ResidentRecord } from '@hostelhub/contracts';
import { apiClient } from '../api/instance';
import { useAuth } from '../auth/AuthProvider';

type ResidentForm = {
  fullName: string;
  fatherName: string;
  phone: string;
  email: string;
  whatsapp: string;
  dateOfBirth: string;
  gender: string;
  identityNumber: string;
  guardianName: string;
  guardianPhone: string;
  address: string;
  status: 'active' | 'inactive' | 'archived';
};

const emptyForm: ResidentForm = {
  fullName: '',
  fatherName: '',
  phone: '',
  email: '',
  whatsapp: '',
  dateOfBirth: '',
  gender: '',
  identityNumber: '',
  guardianName: '',
  guardianPhone: '',
  address: '',
  status: 'active',
};

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function readable(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const fieldStyle = {
  width: '100%',
  padding: '10px 12px',
  border: '1px solid #d7dce3',
  borderRadius: 8,
  font: 'inherit',
  boxSizing: 'border-box' as const,
};
const labelStyle = { display: 'grid', gap: 6, fontSize: 13, fontWeight: 600, color: '#344054' };

export function ResidentsPage() {
  const { accessToken } = useAuth();
  const [residents, setResidents] = useState<ResidentRecord[]>([]);
  const [form, setForm] = useState<ResidentForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError('');
    try {
      const result = await apiClient.get('/residents', residentListResponseSchema, accessToken);
      setResidents(result.data.items);
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return residents;
    return residents.filter((resident) =>
      [resident.fullName, resident.fatherName, resident.phone, resident.email ?? ''].some((value) =>
        value.toLowerCase().includes(term),
      ),
    );
  }, [residents, search]);

  function change<K extends keyof ResidentForm>(key: K, value: ResidentForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function startEdit(resident: ResidentRecord) {
    setEditingId(resident._id);
    setForm({
      fullName: resident.fullName,
      fatherName: resident.fatherName,
      phone: resident.phone,
      email: resident.email ?? '',
      whatsapp: resident.whatsapp ?? '',
      dateOfBirth: resident.dateOfBirth ?? '',
      gender: resident.gender ?? '',
      identityNumber: '',
      guardianName: resident.guardianName ?? '',
      guardianPhone: resident.guardianPhone ?? '',
      address: resident.address ?? '',
      status: resident.status,
    });
    setNotice('');
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm(emptyForm);
    setError('');
    setNotice('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken) return;
    setSaving(true);
    setError('');
    setNotice('');

    const payload = {
      fullName: form.fullName.trim(),
      fatherName: form.fatherName.trim(),
      phone: form.phone.trim(),
      email: form.email.trim() || null,
      whatsapp: form.whatsapp.trim() || null,
      dateOfBirth: form.dateOfBirth || null,
      ...(form.gender ? { gender: form.gender } : {}),
      ...(form.identityNumber.trim() ? { identityNumber: form.identityNumber.trim() } : {}),
      guardianName: form.guardianName.trim() || null,
      guardianPhone: form.guardianPhone.trim() || null,
      address: form.address.trim() || null,
      ...(editingId ? { status: form.status } : {}),
    };

    try {
      if (editingId) {
        await apiClient.patch(
          `/residents/${editingId}`,
          residentResponseSchema,
          accessToken,
          payload,
        );
        setNotice('Resident record updated successfully.');
      } else {
        await apiClient.post('/residents', residentResponseSchema, payload, accessToken);
        setNotice('Resident added successfully.');
      }
      setEditingId(null);
      setForm(emptyForm);
      await load();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section style={{ display: 'grid', gap: 20, color: '#172033' }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 16,
          flexWrap: 'wrap',
          alignItems: 'center',
        }}
      >
        <div>
          <span style={{ color: '#667085', fontSize: 12, fontWeight: 700, letterSpacing: 1 }}>
            HOSTEL OPERATIONS
          </span>
          <h1 style={{ margin: '6px 0', fontSize: 28 }}>Residents Management</h1>
          <p style={{ margin: 0, color: '#667085' }}>
            Register residents and maintain their personal and guardian information.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          style={{
            padding: '10px 15px',
            border: '1px solid #d0d5dd',
            borderRadius: 8,
            background: '#fff',
            cursor: 'pointer',
          }}
        >
          Refresh records
        </button>
      </header>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))',
          gap: 12,
        }}
      >
        {[
          ['Total residents', residents.length],
          ['Active', residents.filter((r) => r.status === 'active').length],
          ['Inactive', residents.filter((r) => r.status === 'inactive').length],
          ['Archived', residents.filter((r) => r.status === 'archived').length],
        ].map(([label, value]) => (
          <div
            key={label}
            style={{
              background: '#fff',
              border: '1px solid #e4e7ec',
              borderRadius: 12,
              padding: 16,
            }}
          >
            <div style={{ color: '#667085', fontSize: 13 }}>{label}</div>
            <strong style={{ display: 'block', fontSize: 25, marginTop: 6 }}>{value}</strong>
          </div>
        ))}
      </div>

      {(error || notice) && (
        <div
          role={error ? 'alert' : 'status'}
          style={{
            padding: 12,
            borderRadius: 8,
            background: error ? '#fef3f2' : '#ecfdf3',
            color: error ? '#b42318' : '#027a48',
          }}
        >
          {error || notice}
        </div>
      )}

      <form
        onSubmit={(event) => void submit(event)}
        style={{
          background: '#fff',
          border: '1px solid #e4e7ec',
          borderRadius: 12,
          padding: 20,
          display: 'grid',
          gap: 14,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <h2 style={{ margin: 0, fontSize: 18 }}>
            {editingId ? 'Update resident' : 'Register new resident'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={cancelEdit}
              style={{ border: 0, background: 'transparent', color: '#475467', cursor: 'pointer' }}
            >
              Cancel editing
            </button>
          )}
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))',
            gap: 12,
          }}
        >
          <label style={labelStyle}>
            Full name *
            <input
              required
              minLength={2}
              maxLength={150}
              value={form.fullName}
              onChange={(e) => change('fullName', e.target.value)}
              style={fieldStyle}
            />
          </label>
          <label style={labelStyle}>
            Father name *
            <input
              required
              minLength={2}
              maxLength={150}
              value={form.fatherName}
              onChange={(e) => change('fatherName', e.target.value)}
              style={fieldStyle}
            />
          </label>
          <label style={labelStyle}>
            Phone number *
            <input
              required
              minLength={7}
              maxLength={20}
              value={form.phone}
              onChange={(e) => change('phone', e.target.value)}
              style={fieldStyle}
            />
          </label>
          <label style={labelStyle}>
            Email
            <input
              type="email"
              maxLength={254}
              value={form.email}
              onChange={(e) => change('email', e.target.value)}
              style={fieldStyle}
            />
          </label>
          <label style={labelStyle}>
            WhatsApp
            <input
              maxLength={20}
              value={form.whatsapp}
              onChange={(e) => change('whatsapp', e.target.value)}
              style={fieldStyle}
            />
          </label>
          <label style={labelStyle}>
            Date of birth
            <input
              type="date"
              value={form.dateOfBirth}
              onChange={(e) => change('dateOfBirth', e.target.value)}
              style={fieldStyle}
            />
          </label>
          <label style={labelStyle}>
            Gender
            <select
              value={form.gender}
              onChange={(e) => change('gender', e.target.value)}
              style={fieldStyle}
            >
              <option value="">Not specified</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
              <option value="prefer_not_to_say">Prefer not to say</option>
            </select>
          </label>
          <label style={labelStyle}>
            CNIC / B-Form (13 digits)
            <input
              inputMode="numeric"
              pattern="[0-9]{13}"
              maxLength={13}
              value={form.identityNumber}
              onChange={(e) =>
                change('identityNumber', e.target.value.replace(/\D/g, '').slice(0, 13))
              }
              placeholder="Optional"
              style={fieldStyle}
            />
            <small style={{ color: '#667085', fontWeight: 400 }}>
              Stored encrypted; only a masked value is displayed later.
            </small>
          </label>
          <label style={labelStyle}>
            Guardian name
            <input
              maxLength={150}
              value={form.guardianName}
              onChange={(e) => change('guardianName', e.target.value)}
              style={fieldStyle}
            />
          </label>
          <label style={labelStyle}>
            Guardian phone
            <input
              minLength={7}
              maxLength={20}
              value={form.guardianPhone}
              onChange={(e) => change('guardianPhone', e.target.value)}
              style={fieldStyle}
            />
          </label>
          {editingId && (
            <label style={labelStyle}>
              Resident status
              <select
                value={form.status}
                onChange={(e) => change('status', e.target.value as ResidentForm['status'])}
                style={fieldStyle}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="archived">Archived</option>
              </select>
            </label>
          )}
        </div>
        <label style={labelStyle}>
          Residential address
          <textarea
            rows={2}
            maxLength={500}
            value={form.address}
            onChange={(e) => change('address', e.target.value)}
            style={{ ...fieldStyle, resize: 'vertical' }}
          />
        </label>
        <div>
          <button
            type="submit"
            disabled={saving}
            style={{
              padding: '11px 18px',
              border: 0,
              borderRadius: 8,
              background: '#172b4d',
              color: '#fff',
              fontWeight: 700,
              cursor: saving ? 'wait' : 'pointer',
            }}
          >
            {saving ? 'Saving...' : editingId ? 'Save changes' : 'Add resident'}
          </button>
        </div>
      </form>

      <section
        style={{
          background: '#fff',
          border: '1px solid #e4e7ec',
          borderRadius: 12,
          padding: 20,
          display: 'grid',
          gap: 14,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <h2 style={{ margin: 0, fontSize: 18 }}>Resident directory</h2>
          <input
            aria-label="Search residents"
            placeholder="Search name, father, phone or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ ...fieldStyle, maxWidth: 320 }}
          />
        </div>
        {loading ? (
          <p>Loading residents...</p>
        ) : filtered.length === 0 ? (
          <p style={{ color: '#667085' }}>
            {residents.length
              ? 'No residents match your search.'
              : 'No resident records yet. Register the first resident above.'}
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760, fontSize: 14 }}
            >
              <thead>
                <tr
                  style={{ textAlign: 'left', color: '#667085', borderBottom: '1px solid #e4e7ec' }}
                >
                  {['Resident', 'Phone', 'Guardian', 'CNIC', 'Status', 'Action'].map((heading) => (
                    <th key={heading} style={{ padding: '10px 8px' }}>
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((resident) => (
                  <tr key={resident._id} style={{ borderBottom: '1px solid #f0f1f3' }}>
                    <td style={{ padding: '12px 8px' }}>
                      <strong>{resident.fullName}</strong>
                      <div style={{ color: '#667085', fontSize: 12 }}>
                        Father: {resident.fatherName}
                      </div>
                    </td>
                    <td style={{ padding: '12px 8px' }}>{resident.phone}</td>
                    <td style={{ padding: '12px 8px' }}>
                      {resident.guardianName || 'â€”'}
                      <div style={{ color: '#667085', fontSize: 12 }}>
                        {resident.guardianPhone || ''}
                      </div>
                    </td>
                    <td style={{ padding: '12px 8px' }}>
                      {resident.identityMasked || 'Not provided'}
                    </td>
                    <td style={{ padding: '12px 8px' }}>{readable(resident.status)}</td>
                    <td style={{ padding: '12px 8px' }}>
                      <button
                        type="button"
                        onClick={() => startEdit(resident)}
                        style={{
                          border: '1px solid #d0d5dd',
                          borderRadius: 7,
                          background: '#fff',
                          padding: '7px 10px',
                          cursor: 'pointer',
                        }}
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div style={{ color: '#667085', fontSize: 12 }}>
          Showing {filtered.length} of {residents.length} residents. Personal identity numbers are
          never displayed in full.
        </div>
      </section>
    </section>
  );
}
