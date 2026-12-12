import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../auth/AuthProvider';

const navigation = [
  { to: '/owner', label: 'Overview', icon: '▦', end: true },
  { to: '/owner/rooms', label: 'Rooms & Beds', icon: '▤' },
  { to: '/owner/residents', label: 'Residents', icon: '♙' },
  { to: '/owner/admissions', label: 'Admissions', icon: '♙' },
  { to: '/owner/fees', label: 'Fees & Payments', icon: '₨' },
  { to: '/owner/staff', label: 'Staff Management', icon: '♙' },
];

export function OwnerLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  const currentPage =
    navigation.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    )?.label ?? 'Owner Workspace';

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError('');

    try {
      await logout();
    } catch {
      setLogoutError('Sign out could not be confirmed. Please try again.');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="owner-shell">
      {mobileOpen && (
        <button
          className="owner-sidebar-overlay"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside className={`owner-sidebar ${mobileOpen ? 'owner-sidebar-open' : ''}`}>
        <NavLink to="/owner" className="owner-brand" onClick={() => setMobileOpen(false)}>
          <span className="owner-brand-mark">H</span>
          <span>
            HostelHub
            <small>HOSTEL MANAGEMENT</small>
          </span>
        </NavLink>

        <div className="owner-nav-label">WORKSPACE</div>

        <nav className="owner-nav">
          {navigation.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => `owner-nav-link ${isActive ? 'owner-nav-active' : ''}`}
            >
              <span className="owner-nav-icon">{item.icon}</span>
              <span>{item.label}</span>
              <span className="owner-nav-arrow">›</span>
            </NavLink>
          ))}
        </nav>

        <div className="owner-sidebar-bottom">
          <div className="owner-help-card">
            <span className="owner-help-icon">?</span>
            <div>
              <strong>Need assistance?</strong>
              <small>HostelHub workspace</small>
            </div>
          </div>
          <div className="owner-sidebar-version">HOSTELHUB · OWNER PANEL</div>
        </div>
      </aside>

      <div className="owner-main">
        <header className="owner-topbar">
          <div className="owner-topbar-left">
            <button
              type="button"
              className="owner-menu-toggle"
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label="Toggle navigation"
            >
              ☰
            </button>
            <div>
              <div className="owner-breadcrumb">OWNER WORKSPACE / {currentPage.toUpperCase()}</div>
              <h2>{currentPage}</h2>
            </div>
          </div>

          <div className="owner-profile">
            <div className="owner-avatar">{(user?.email?.charAt(0) ?? 'O').toUpperCase()}</div>
            <div className="owner-profile-info">
              <strong>Hostel Owner</strong>
              <span>{user?.email ?? 'Owner account'}</span>
            </div>
            <button
              type="button"
              className="owner-logout"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
            >
              {loggingOut ? 'Signing out...' : 'Sign out'}
            </button>
          </div>
        </header>

        <main className="owner-layout-content">
          {logoutError && (
            <div className="owner-layout-error" role="alert">
              {logoutError}
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
