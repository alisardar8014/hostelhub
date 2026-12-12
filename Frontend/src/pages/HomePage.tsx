import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  createHostelSchema,
  hostelRecordSchema,
  successEnvelopeSchema,
} from '@hostelhub/contracts';
import type { HostelType } from '@hostelhub/contracts';
import { apiClient } from '../api/instance';

const registrationResponseSchema = successEnvelopeSchema(hostelRecordSchema);

const hostelTypes: { value: HostelType; label: string }[] = [
  { value: 'boys', label: 'Boys hostel' },
  { value: 'girls', label: 'Girls hostel' },
  { value: 'university', label: 'University hostel' },
  { value: 'private_student', label: 'Private student hostel' },
  { value: 'working_professionals', label: 'Working professionals' },
  { value: 'mixed', label: 'Mixed hostel' },
];

const initialForm = {
  name: '',
  type: 'boys' as HostelType,
  ownerName: '',
  ownerFatherName: '',
  ownerCnic: '',
  ownerNationality: 'Pakistani',
  ownerWhatsApp: '',
  ownerAlternatePhone: '',
  ownerOccupation: '',
  ownerResidentialAddress: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  emergencyContactRelationship: '',
  ownerEmail: '',
  ownerPhone: '',
  addressLine: '',
  city: '',
  province: '',
  postalCode: '',
  totalCapacity: '',
};

export function HomePage() {
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  function updateField(
    event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
    setError('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess('');

    const parsed = createHostelSchema.safeParse({
      name: form.name,
      type: form.type,
      ownerName: form.ownerName,
      ownerEmail: form.ownerEmail,
      ownerPhone: form.ownerPhone,
      ownerFatherName: form.ownerFatherName,
      ownerCnic: form.ownerCnic,
      ownerNationality: form.ownerNationality,
      ownerWhatsApp: form.ownerWhatsApp || undefined,
      ownerAlternatePhone: form.ownerAlternatePhone || undefined,
      ownerOccupation: form.ownerOccupation || undefined,
      ownerResidentialAddress: form.ownerResidentialAddress,
      emergencyContactName: form.emergencyContactName || undefined,
      emergencyContactPhone: form.emergencyContactPhone || undefined,
      emergencyContactRelationship: form.emergencyContactRelationship || undefined,
      address: {
        addressLine: form.addressLine,
        city: form.city,
        province: form.province,
        postalCode: form.postalCode || undefined,
      },
      totalCapacity: Number(form.totalCapacity),
    });

    if (!parsed.success) {
      setError('Please check all fields. Some information is missing or invalid.');
      return;
    }

    setLoading(true);

    try {
      const response = await apiClient.post('/hostels', registrationResponseSchema, parsed.data);

      setSuccess(
        `Registration submitted successfully! Your registration ID is ${response.data._id}. Status: Pending approval.`,
      );
      setForm(initialForm);
    } catch (caught: unknown) {
      const message =
        typeof caught === 'object' &&
        caught !== null &&
        'message' in caught &&
        typeof caught.message === 'string'
          ? caught.message
          : 'Registration failed. Please try again.';

      setError(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="registration-page">
      <header className="registration-header">
        <a href="/" className="registration-brand">
          <span className="registration-brand-mark">H</span>
          <span>HostelHub</span>
        </a>
        <a href="/login" className="registration-login">
          Super Admin Login
        </a>
      </header>

      <section className="registration-container">
        <div className="registration-intro">
          <span className="registration-eyebrow">HOSTEL PARTNER REGISTRATION</span>
          <h1>Register your hostel</h1>
          <p>
            Submit your hostel information to join HostelHub. Our administration team will review
            your registration.
          </p>
        </div>

        <form className="registration-form" onSubmit={(event) => void handleSubmit(event)}>
          <section className="registration-section">
            <h2>Hostel information</h2>
            <div className="registration-grid">
              <label>
                Hostel name *
                <input
                  name="name"
                  value={form.name}
                  onChange={updateField}
                  minLength={2}
                  maxLength={150}
                  required
                  placeholder="Enter hostel name"
                />
              </label>

              <label>
                Hostel type *
                <select name="type" value={form.type} onChange={updateField}>
                  {hostelTypes.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Total bed capacity *
                <input
                  name="totalCapacity"
                  type="number"
                  min="1"
                  max="10000"
                  value={form.totalCapacity}
                  onChange={updateField}
                  required
                  placeholder="Example: 100"
                />
              </label>
            </div>
          </section>

          <section className="registration-section">
            <h2>Owner information</h2>
            <div className="registration-grid">
              <label>
                Owner full name *
                <input
                  name="ownerName"
                  value={form.ownerName}
                  onChange={updateField}
                  minLength={2}
                  maxLength={120}
                  required
                  placeholder="Your full name"
                />
              </label>

              <label>
                Email address *
                <input
                  name="ownerEmail"
                  type="email"
                  value={form.ownerEmail}
                  onChange={updateField}
                  maxLength={254}
                  required
                  placeholder="owner@example.com"
                />
              </label>

              <label>
                Phone number *
                <input
                  name="ownerPhone"
                  type="tel"
                  value={form.ownerPhone}
                  onChange={updateField}
                  minLength={7}
                  maxLength={25}
                  required
                  placeholder="+92 300 1234567"
                />
              </label>
            </div>
          </section>

          <section className="registration-section">
            <h2>Owner personal details</h2>
            <div className="registration-grid">
              <label>
                Father's full name *
                <input
                  name="ownerFatherName"
                  value={form.ownerFatherName}
                  onChange={updateField}
                  minLength={2}
                  maxLength={120}
                  required
                  placeholder="Father's full name"
                />
              </label>

              <label>
                CNIC number *
                <input
                  name="ownerCnic"
                  value={form.ownerCnic}
                  onChange={updateField}
                  inputMode="numeric"
                  pattern="([0-9]{13}|[0-9]{5}-[0-9]{7}-[0-9])"
                  maxLength={15}
                  required
                  placeholder="12345-1234567-1"
                  title="Enter a 13-digit CNIC, with or without dashes"
                />
              </label>

              <label>
                Nationality *
                <input
                  name="ownerNationality"
                  value={form.ownerNationality}
                  onChange={updateField}
                  minLength={2}
                  maxLength={80}
                  required
                  placeholder="Pakistani"
                />
              </label>

              <label>
                WhatsApp number
                <input
                  name="ownerWhatsApp"
                  type="tel"
                  value={form.ownerWhatsApp}
                  onChange={updateField}
                  minLength={7}
                  maxLength={25}
                  placeholder="+92 300 1234567"
                />
              </label>

              <label>
                Alternate contact number
                <input
                  name="ownerAlternatePhone"
                  type="tel"
                  value={form.ownerAlternatePhone}
                  onChange={updateField}
                  minLength={7}
                  maxLength={25}
                  placeholder="Optional"
                />
              </label>

              <label>
                Occupation
                <input
                  name="ownerOccupation"
                  value={form.ownerOccupation}
                  onChange={updateField}
                  minLength={2}
                  maxLength={100}
                  placeholder="Your occupation"
                />
              </label>

              <label className="registration-full">
                Owner residential address *
                <textarea
                  name="ownerResidentialAddress"
                  value={form.ownerResidentialAddress}
                  onChange={updateField}
                  minLength={5}
                  maxLength={500}
                  required
                  placeholder="Enter your residential address"
                  rows={3}
                />
              </label>
            </div>
          </section>

          <section className="registration-section">
            <h2>Emergency contact (optional)</h2>
            <div className="registration-grid">
              <label>
                Contact person's name
                <input
                  name="emergencyContactName"
                  value={form.emergencyContactName}
                  onChange={updateField}
                  minLength={2}
                  maxLength={120}
                  placeholder="Full name"
                />
              </label>

              <label>
                Contact phone number
                <input
                  name="emergencyContactPhone"
                  type="tel"
                  value={form.emergencyContactPhone}
                  onChange={updateField}
                  minLength={7}
                  maxLength={25}
                  placeholder="+92 300 1234567"
                />
              </label>

              <label>
                Relationship
                <input
                  name="emergencyContactRelationship"
                  value={form.emergencyContactRelationship}
                  onChange={updateField}
                  minLength={2}
                  maxLength={60}
                  placeholder="e.g. Brother, spouse"
                />
              </label>
            </div>
            <p>Complete all three emergency contact fields if you choose to provide one.</p>
          </section>

          <section className="registration-section">
            <h2>Hostel address</h2>
            <div className="registration-grid">
              <label className="registration-full">
                Complete address *
                <textarea
                  name="addressLine"
                  value={form.addressLine}
                  onChange={updateField}
                  minLength={5}
                  maxLength={300}
                  required
                  placeholder="House number, street, area..."
                  rows={3}
                />
              </label>

              <label>
                City *
                <input
                  name="city"
                  value={form.city}
                  onChange={updateField}
                  minLength={2}
                  maxLength={100}
                  required
                  placeholder="City"
                />
              </label>

              <label>
                Province *
                <input
                  name="province"
                  value={form.province}
                  onChange={updateField}
                  minLength={2}
                  maxLength={100}
                  required
                  placeholder="Province"
                />
              </label>

              <label>
                Postal code
                <input
                  name="postalCode"
                  value={form.postalCode}
                  onChange={updateField}
                  maxLength={20}
                  placeholder="Optional"
                />
              </label>
            </div>
          </section>

          {error && (
            <div className="registration-error" role="alert">
              {error}
            </div>
          )}
          {success && (
            <div className="registration-success" role="status">
              {success}
            </div>
          )}

          <div className="registration-submit">
            <p>All registrations are subject to Super Admin approval.</p>
            <button type="submit" disabled={loading}>
              {loading ? 'Submitting registration...' : 'Submit registration'}
            </button>
          </div>
        </form>

        <footer className="registration-footer">
          HostelHub Pakistan · Hostel management platform
        </footer>
      </section>
    </main>
  );
}
