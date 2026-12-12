import { useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { HostelManagement } from '../features/hostels/HostelManagement';

const sections = [
  { id: 'overview', label: 'Overview', icon: '?' },
  { id: 'hostels', label: 'Hostel management', icon: 'H' },
  { id: 'subscriptions', label: 'Subscriptions', icon: '?' },
  { id: 'payments', label: 'Payment approvals', icon: '?' },
  { id: 'users', label: 'Users & access', icon: '?' },
];

export function DashboardPage() {
  const { user, logout } = useAuth();
  const [active, setActive] = useState('overview');
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
    }
  }

  const currentSection = sections.find((item) => item.id === active);

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <a className="admin-brand" href="/admin">
          <span className="brand-mark">H</span>
          <span>
            HostelHub<small>ADMIN CONSOLE</small>
          </span>
        </a>

        <div className="sidebar-label">WORKSPACE</div>
        <nav className="admin-nav" aria-label="Admin navigation">
          {sections.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${active === item.id ? 'active' : ''}`}
              onClick={() => setActive(item.id)}
            >
              <span className="nav-icon">{item.icon}</span>
              {item.label}
              {item.id === 'payments' && <span className="nav-soon">NEW</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <span className="help-icon">?</span>
            <div>
              <strong>Need assistance?</strong>
              <small>Support tools coming soon</small>
            </div>
          </div>
          <div className="sidebar-version">HOSTELHUB FOUNDATION</div>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div className="breadcrumb">
            Workspace <span>/</span> {currentSection?.label}
          </div>
          <div className="topbar-user">
            <div className="user-avatar">{user?.email?.charAt(0).toUpperCase() ?? 'A'}</div>
            <div className="user-info">
              <strong>Super Admin</strong>
              <span>{user?.email}</span>
            </div>
            <button
              className="logout-button"
              onClick={() => {
                void handleLogout();
              }}
              disabled={loggingOut}
            >
              {loggingOut ? 'Signing out...' : 'Sign out'}
            </button>
          </div>
        </header>

        <div className="dashboard-content">
          <div className="welcome-row">
            <div>
              <span className="eyebrow">SUPER ADMIN WORKSPACE</span>
              <h1>{active === 'overview' ? 'Dashboard overview' : currentSection?.label}</h1>
              <p>Welcome back. Here is your HostelHub platform workspace.</p>
            </div>
            <div className="date-chip">
              {new Date().toLocaleDateString(undefined, {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </div>
          </div>

          {active === 'overview' ? (
            <>
              <div className="platform-banner">
                <div className="platform-banner-icon">✓</div>
                <div>
                  <strong>Your admin workspace is ready</strong>
                  <p>Authentication is active. You are signed in with Super Admin access.</p>
                </div>
                <span className="status-pill">
                  <i /> SECURE SESSION
                </span>
              </div>

              <div className="section-heading">
                <div>
                  <h2>Platform modules</h2>
                  <p>Core administration areas</p>
                </div>
              </div>

              <div className="module-grid">
                {sections.slice(1).map((item, index) => (
                  <button className="module-card" key={item.id} onClick={() => setActive(item.id)}>
                    <span className={`module-icon module-icon-${index}`}>{item.icon}</span>
                    <strong>{item.label}</strong>
                    <p>
                      {
                        [
                          'Manage registered hostel organizations and branches.',
                          'Configure plans, billing cycles and trial policies.',
                          'Review and approve manual payment submissions.',
                          'Manage administrator, staff and resident access.',
                        ][index]
                      }
                    </p>
                    <span className="module-link">
                      Open module <b>→</b>
                    </span>
                  </button>
                ))}
              </div>

              <div className="next-step-panel">
                <div>
                  <span className="eyebrow">DEVELOPMENT STATUS</span>
                  <h2>Foundation is connected</h2>
                  <p>
                    Hostel registration management is now connected to the live backend. Other
                    administration modules will be implemented next.
                  </p>
                </div>
                <span className="foundation-tag">PHASE 1</span>
              </div>
            </>
          ) : active === 'hostels' ? (
            <HostelManagement />
          ) : (
            <div className="coming-soon-panel">
              <div className="coming-soon-icon">{currentSection?.icon}</div>
              <span className="eyebrow">ADMIN MODULE</span>
              <h2>{currentSection?.label}</h2>
              <p>
                This module is reserved in the dashboard. Its database operations and workflows will
                be implemented next.
              </p>
              <button className="back-overview" onClick={() => setActive('overview')}>
                ← Back to overview
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
