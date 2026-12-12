import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { staffInvitationAcceptedResponseSchema } from '@hostelhub/contracts';
import { ApiError } from '../api/client';
import { apiClient } from '../api/instance';

export function StaffInvitationPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [acceptedEmail, setAcceptedEmail] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (token.length < 20 || token.length > 200) {
      setError('Invitation link is missing or invalid. Ask the owner for a new link.');
      return;
    }
    if (password.length < 12 || password.length > 128) {
      setError('Password must contain 12–128 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const response = await apiClient.post(
        '/staff-invitations/accept',
        staffInvitationAcceptedResponseSchema,
        { token, password },
      );
      setAcceptedEmail(response.data.email);
      setPassword('');
      setConfirmPassword('');
      await navigate('/staff-invitation/accept', { replace: true });
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 404)
        setError('Invitation is invalid, expired, revoked or already used. Contact the owner.');
      else if (caught instanceof ApiError && caught.status === 409)
        setError('An account already exists for this email. Contact the owner.');
      else if (caught instanceof ApiError && caught.status === 429)
        setError('Too many attempts. Please wait before trying again.');
      else setError(caught instanceof Error ? caught.message : 'Unable to activate the account.');
    } finally {
      setSubmitting(false);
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
          Sign in
        </Link>
      </header>
      <section className="owner-invitation-container">
        {acceptedEmail ? (
          <div className="owner-invitation-card">
            <div className="owner-invitation-success-icon">✓</div>
            <span className="registration-eyebrow">ACCOUNT ACTIVATED</span>
            <h1>Welcome to the team</h1>
            <p className="owner-invitation-description">Your staff account is ready.</p>
            <div className="owner-invitation-email">{acceptedEmail}</div>
            <p className="owner-invitation-description">
              Sign in using your email and the password you created.
            </p>
            <Link className="owner-invitation-button" to="/login">
              Continue to sign in
            </Link>
          </div>
        ) : (
          <>
            <div className="owner-invitation-intro">
              <span className="registration-eyebrow">HOSTELHUB STAFF ONBOARDING</span>
              <h1>Activate your staff account</h1>
              <p>
                Create a secure password to access your assigned workspace. This invitation can only
                be used once.
              </p>
            </div>
            <form className="owner-invitation-card" onSubmit={(event) => void submit(event)}>
              {!token && (
                <div className="registration-error" role="alert">
                  Invitation token is missing. Open the complete link shared by your hostel owner.
                </div>
              )}
              <label className="owner-invitation-label" htmlFor="staff-password">
                Create password
              </label>
              <div className="owner-invitation-password">
                <input
                  id="staff-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={12}
                  maxLength={128}
                  required
                  disabled={!token || submitting}
                  placeholder="At least 12 characters"
                />
                <button type="button" onClick={() => setShowPassword((value) => !value)}>
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <p className="owner-invitation-hint">
                Use 12–128 characters and choose a unique password.
              </p>
              <label className="owner-invitation-label" htmlFor="staff-confirm-password">
                Confirm password
              </label>
              <input
                className="owner-invitation-input"
                id="staff-confirm-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={12}
                maxLength={128}
                required
                disabled={!token || submitting}
                placeholder="Enter your password again"
              />
              {error && (
                <div className="registration-error" role="alert">
                  {error}
                </div>
              )}
              <button
                className="owner-invitation-button"
                type="submit"
                disabled={!token || submitting}
              >
                {submitting ? 'Activating account...' : 'Activate staff account'}
              </button>
              <p className="owner-invitation-security">
                Your invitation is one-time use. Your password is securely hashed by HostelHub.
              </p>
            </form>
          </>
        )}
        <footer className="registration-footer">
          HostelHub Pakistan · Hostel management platform
        </footer>
      </section>
    </main>
  );
}
