import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ownerDashboardResponseSchema } from '@hostelhub/contracts';
import type { OwnerDashboard } from '@hostelhub/contracts';
import { apiClient } from '../api/instance';
import { useAuth } from '../auth/AuthProvider';

function readableStatus(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function OwnerDashboardPage() {
  const { user, accessToken, logout } = useAuth();
  const [dashboard, setDashboard] = useState<OwnerDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  const loadDashboard = useCallback(async () => {
    if (!accessToken) {
      setError('Your session is not ready. Please sign in again.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await apiClient.get(
        '/owner/dashboard',
        ownerDashboardResponseSchema,
        accessToken,
      );
      setDashboard(response.data);
    } catch (cause) {
      setDashboard(null);
      const message =
        typeof cause === 'object' &&
        cause !== null &&
        'message' in cause &&
        typeof cause.message === 'string'
          ? cause.message
          : 'Unable to load your owner workspace. Please try again.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError('');

    try {
      await logout();
    } catch {
      setLogoutError(
        'Your local session has been closed, but the server sign-out could not be confirmed.',
      );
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

      <section className="owner-dashboard-content">
        <div className="owner-dashboard-heading">
          <div>
            <span className="registration-eyebrow">OWNER OVERVIEW</span>
            <h1>Welcome to HostelHub</h1>
            <p>Your hostel workspace and subscription overview.</p>
          </div>
          <button
            className="owner-dashboard-refresh"
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
          >
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>

        {logoutError && (
          <div className="registration-error" role="alert">
            {logoutError}
          </div>
        )}

        {loading && (
          <div className="owner-dashboard-message" role="status">
            Loading your secure workspace...
          </div>
        )}

        {!loading && error && (
          <div className="owner-dashboard-error" role="alert">
            <strong>Dashboard could not be loaded</strong>
            <p>{error}</p>
            <button type="button" onClick={() => void loadDashboard()}>
              Try again
            </button>
          </div>
        )}

        {!loading && !error && dashboard && (
          <>
            <section className="owner-dashboard-summary">
              <article className="owner-dashboard-card owner-dashboard-primary">
                <span>HOSTEL</span>
                <h2>{dashboard.hostel?.name ?? 'No linked hostel yet'}</h2>
                <p>
                  {dashboard.hostel
                    ? `${readableStatus(dashboard.hostel.type)} · ${dashboard.hostel.city}, ${dashboard.hostel.province}`
                    : 'Your hostel information will appear here when it is linked to your owner account.'}
                </p>
                {dashboard.hostel && (
                  <div className="owner-dashboard-card-meta">
                    <span className={`hostel-status status-${dashboard.hostel.status}`}>
                      {readableStatus(dashboard.hostel.status)}
                    </span>
                    <span>{dashboard.hostel.totalCapacity} total beds capacity</span>
                  </div>
                )}
              </article>

              <article className="owner-dashboard-card">
                <span>SUBSCRIPTION</span>
                <h2>{readableStatus(dashboard.tenant.status)}</h2>
                <p>
                  {dashboard.tenant.status === 'trial'
                    ? dashboard.tenant.trialEndsAt
                      ? `Trial ends ${new Date(dashboard.tenant.trialEndsAt).toLocaleDateString()}`
                      : 'Your account is currently on a trial.'
                    : 'Your tenant account is active.'}
                </p>
              </article>

              <article className="owner-dashboard-card">
                <span>BRANCH</span>
                <h2>{dashboard.branch.name}</h2>
                <p>
                  {dashboard.branch.code}
                  {dashboard.branch.city ? ` · ${dashboard.branch.city}` : ''}
                  {dashboard.branch.province ? `, ${dashboard.branch.province}` : ''}
                </p>
              </article>
            </section>

            <section className="owner-dashboard-next">
              <span className="registration-eyebrow">WORKSPACE FOUNDATION</span>
              <h2>Your owner workspace is connected</h2>
              <p>
                Manage your hostel operations from one workspace. Rooms, beds, and resident
                admissions are available below.
              </p>
              <div className="rooms-row-actions">
                <Link className="rooms-back-link" to="/owner/rooms">
                  Manage Rooms & Beds
                </Link>
                <Link className="rooms-back-link" to="/owner/admissions">
                  Manage Admissions
                </Link>
                <Link className="rooms-back-link" to="/owner/fees">
                  Manage Fees & Payments
                </Link>
              </div>
            </section>
          </>
        )}
      </section>
    </main>
  );
}
