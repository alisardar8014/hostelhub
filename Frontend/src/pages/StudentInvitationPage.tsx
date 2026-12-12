import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  acceptStudentInvitationRequestSchema,
  acceptStudentInvitationResponseSchema,
  successEnvelopeSchema,
} from '@hostelhub/contracts';
import { apiClient } from '../api/instance';

const studentInvitationEnvelopeSchema = successEnvelopeSchema(
  acceptStudentInvitationResponseSchema,
);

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

export function StudentInvitationPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const token = searchParams.get('token') ?? '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [acceptedEmail, setAcceptedEmail] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (!token) {
      setError('This activation link is invalid or incomplete.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    const validation = acceptStudentInvitationRequestSchema.safeParse({
      token,
      password,
    });

    if (!validation.success) {
      setError(validation.error.issues[0]?.message ?? 'Please enter a valid password.');
      return;
    }

    setSaving(true);

    try {
      const response = await apiClient.post(
        '/student-invitations/accept',
        studentInvitationEnvelopeSchema,
        validation.data,
      );

      setAcceptedEmail(response.data.email);

      // Remove the invitation token from the browser address bar.
      void navigate('/student-invitation/accept', { replace: true });
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="registration-page">
      <header className="registration-header">
        <Link to="/" className="registration-brand">
          <span className="registration-brand-mark">H</span>
          <span>HostelHub</span>
        </Link>

        <Link to="/login" className="registration-login">
          Student login
        </Link>
      </header>

      <section className="owner-invitation-container">
        <div className="owner-invitation-card">
          {acceptedEmail ? (
            <>
              <div className="owner-invitation-success-icon">✓</div>
              <span className="registration-eyebrow">ACCOUNT ACTIVATED</span>
              <h1>Your student account is ready!</h1>

              <p className="owner-invitation-description">
                Your HostelHub student account has been activated successfully.
              </p>

              <p className="owner-invitation-email">{acceptedEmail}</p>

              <Link to="/login" className="owner-invitation-button">
                Continue to login
              </Link>
            </>
          ) : (
            <>
              <span className="registration-eyebrow">STUDENT ACCOUNT</span>

              <h1>Activate your account</h1>

              <p className="owner-invitation-description">
                Create a password to activate your HostelHub student account.
              </p>

              {!token && (
                <div className="registration-error" role="alert">
                  This activation link is missing. Please use the complete invitation link shared by
                  your hostel.
                </div>
              )}

              {error && (
                <div className="registration-error" role="alert">
                  {error}
                </div>
              )}

              <form onSubmit={(event) => void handleSubmit(event)}>
                <label className="owner-invitation-label">
                  Password
                  <input
                    className="owner-invitation-input"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Create a strong password"
                  />
                </label>

                <label className="owner-invitation-label">
                  Confirm password
                  <input
                    className="owner-invitation-input"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder="Enter password again"
                  />
                </label>

                <label className="owner-invitation-hint">
                  <input
                    type="checkbox"
                    checked={showPassword}
                    onChange={(event) => setShowPassword(event.target.checked)}
                  />{' '}
                  Show password
                </label>

                <p className="owner-invitation-hint">
                  Password must be between 12 and 128 characters.
                </p>

                <button
                  type="submit"
                  className="owner-invitation-button"
                  disabled={saving || !token}
                >
                  {saving ? 'Activating account...' : 'Activate account'}
                </button>
              </form>
            </>
          )}
        </div>
      </section>

      <footer className="registration-footer">HostelHub Student Portal</footer>
    </main>
  );
}
