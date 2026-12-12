import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { acceptOwnerInvitationResponseSchema } from '@hostelhub/contracts';
import { ApiError } from '../api/client';
import { apiClient } from '../api/instance';

export function OwnerInvitationPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') ?? '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [acceptedEmail, setAcceptedEmail] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (!token || token.length < 20 || token.length > 200) {
      setError('This invitation link is missing or invalid. Please request a new invitation.');
      return;
    }

    if (password.length < 12 || password.length > 128) {
      setError('Your password must contain between 12 and 128 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }

    setSubmitting(true);

    try {
      const response = await apiClient.post(
        '/owner-invitations/accept',
        acceptOwnerInvitationResponseSchema,
        { token, password },
      );

      setAcceptedEmail(response.data.email);
      setPassword('');
      setConfirmPassword('');

      // Remove the one-time invitation token from the address bar.
      await navigate('/owner-invitation/accept', { replace: true });
    } catch (caught: unknown) {
      if (caught instanceof ApiError) {
        if (caught.status === 404) {
          setError(
            'This invitation is invalid, expired, or has already been used. Please contact HostelHub support for a new invitation.',
          );
        } else if (caught.status === 409) {
          setError(
            'An account already exists for this owner email. Please sign in or contact support.',
          );
        } else if (caught.status === 400) {
          setError(caught.message || 'The password does not meet the security requirements.');
        } else if (caught.status === 429) {
          setError('Too many attempts. Please wait before trying again.');
        } else {
          setError(caught.message || 'We could not accept this invitation. Please try again.');
        }
      } else {
        setError(
          caught instanceof Error
            ? caught.message
            : 'Unable to reach the server. Please try again.',
        );
      }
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
            <div className="owner-invitation-success-icon" aria-hidden="true">
              ✓
            </div>
            <span className="registration-eyebrow">ACCOUNT ACTIVATED</span>
            <h1>Welcome to HostelHub</h1>
            <p className="owner-invitation-description">
              Your owner account has been created successfully.
            </p>
            <div className="owner-invitation-email">{acceptedEmail}</div>
            <p className="owner-invitation-description">
              You can now sign in using your email address and the password you just created.
            </p>
            <Link className="owner-invitation-button" to="/login">
              Continue to sign in
            </Link>
          </div>
        ) : (
          <>
            <div className="owner-invitation-intro">
              <span className="registration-eyebrow">HOSTELHUB OWNER ONBOARDING</span>
              <h1>Activate your owner account</h1>
              <p>
                Create a secure password to access your HostelHub owner workspace. Your invitation
                can only be used once.
              </p>
            </div>

            <form className="owner-invitation-card" onSubmit={(event) => void handleSubmit(event)}>
              {!token && (
                <div className="registration-error" role="alert">
                  The invitation token is missing. Please open the complete invitation link sent to
                  you by HostelHub.
                </div>
              )}

              <label className="owner-invitation-label" htmlFor="owner-password">
                Create password
              </label>
              <div className="owner-invitation-password">
                <input
                  id="owner-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={12}
                  maxLength={128}
                  required
                  placeholder="At least 12 characters"
                  disabled={!token || submitting}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>

              <p className="owner-invitation-hint">
                Use 12–128 characters. Choose a unique password that you do not use elsewhere.
              </p>

              <label className="owner-invitation-label" htmlFor="owner-confirm-password">
                Confirm password
              </label>
              <input
                className="owner-invitation-input"
                id="owner-confirm-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={12}
                maxLength={128}
                required
                placeholder="Enter your password again"
                disabled={!token || submitting}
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
                {submitting ? 'Activating account...' : 'Create owner account'}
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
