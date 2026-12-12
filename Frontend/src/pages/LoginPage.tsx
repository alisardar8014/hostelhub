import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthProvider';

export function LoginPage() {
  const { login, status, user } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  if (status === 'loading') {
    return <div className="auth-loading">Checking your secure session...</div>;
  }

  if (status === 'authenticated' && user?.role === 'super_admin') {
    return <Navigate to="/admin" replace />;
  }

  if (status === 'authenticated' && user?.role === 'owner') {
    return <Navigate to="/owner" replace />;
  }

  if (status === 'authenticated' && user?.role === 'staff') {
    return <Navigate to="/staff" replace />;
  }

  if (status === 'authenticated' && user?.role === 'student') {
    return <Navigate to="/student" replace />;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const authenticatedUser = await login(email.trim(), password);

      if (authenticatedUser.role === 'super_admin') {
        await navigate('/admin', { replace: true });
      } else if (authenticatedUser.role === 'owner') {
        await navigate('/owner', { replace: true });
      } else if (authenticatedUser.role === 'staff') {
        await navigate('/staff', { replace: true });
      } else if (authenticatedUser.role === 'student') {
        await navigate('/student', { replace: true });
      } else {
        setError('This account does not have access to a HostelHub workspace.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-screen">
      <section className="login-brand-panel">
        <div className="brand-lockup">
          <div className="brand-mark">H</div>
          <span>HostelHub</span>
        </div>
        <div className="brand-message">
          <span className="eyebrow">HOSTEL MANAGEMENT PLATFORM</span>
          <h1>
            One platform.
            <br />
            Every hostel.
            <br />
            <span>Better managed.</span>
          </h1>
          <p>Manage your operations, people, payments and properties from one secure workspace.</p>
        </div>
        <div className="brand-bottom">BUILT FOR SMARTER HOSTEL OPERATIONS</div>
      </section>

      <section className="login-form-panel">
        <div className="login-form-wrap">
          <div className="mobile-brand">
            <div className="brand-mark">H</div>
            <strong>HostelHub</strong>
          </div>
          <div className="login-heading">
            <span className="eyebrow">SECURE ACCOUNT ACCESS</span>
            <h2>Welcome back</h2>
            <p>Sign in to continue to your HostelHub workspace.</p>
          </div>

          <form
            className="login-form"
            onSubmit={(event) => {
              void handleSubmit(event);
            }}
          >
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              placeholder="Enter your email address"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />

            <div className="password-label-row">
              <label htmlFor="password">Password</label>
            </div>
            <div className="password-field">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((value) => !value)}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>

            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}

            <button className="login-submit" type="submit" disabled={submitting}>
              {submitting ? 'Signing in...' : 'Sign in'}
              <span aria-hidden="true">→</span>
            </button>
          </form>

          <div className="login-security">
            <span className="security-dot" />
            Secure HostelHub sign-in
          </div>
          <p className="login-copyright">
            © {new Date().getFullYear()} HostelHub. All rights reserved.
          </p>
          <p className="login-copyright">
            Need to register a hostel? <Link to="/">Visit registration</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
