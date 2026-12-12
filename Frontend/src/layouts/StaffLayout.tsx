import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../auth/AuthProvider';

export function StaffLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const currentPage =
    location.pathname === '/staff'
      ? 'Overview'
      : location.pathname === '/staff/residents'
        ? 'Residents'
        : 'Staff Workspace';
  async function signOut() {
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
      <aside className={'owner-sidebar' + (mobileOpen ? ' owner-sidebar-open' : '')}>
        <NavLink to="/staff" className="owner-brand" onClick={() => setMobileOpen(false)}>
          <span className="owner-brand-mark">H</span>
          <span>
            HostelHub<small>STAFF WORKSPACE</small>
          </span>
        </NavLink>
        <div className="owner-nav-label">WORKSPACE</div>
        <nav className="owner-nav">
          <NavLink
            to="/staff"
            end
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) => 'owner-nav-link' + (isActive ? ' owner-nav-active' : '')}
          >
            <span className="owner-nav-icon">⌂</span>
            <span>Overview</span>
            <span className="owner-nav-arrow">›</span>
          </NavLink>
          <NavLink
            to="/staff/residents"
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) => 'owner-nav-link' + (isActive ? ' owner-nav-active' : '')}
          >
            <span className="owner-nav-icon">♙</span>
            <span>Residents</span>
            <span className="owner-nav-arrow">›</span>
          </NavLink>
        </nav>
        <div className="owner-sidebar-bottom">
          <div className="owner-help-card">
            <span className="owner-help-icon">?</span>
            <div>
              <strong>Need assistance?</strong>
              <small>Contact your hostel owner</small>
            </div>
          </div>
          <div className="owner-sidebar-version">HOSTELHUB · STAFF PANEL</div>
        </div>
      </aside>
      <div className="owner-main">
        <header className="owner-topbar">
          <div className="owner-topbar-left">
            <button
              type="button"
              className="owner-menu-toggle"
              onClick={() => setMobileOpen((value) => !value)}
              aria-label="Toggle navigation"
            >
              ☰
            </button>
            <div>
              <div className="owner-breadcrumb">STAFF WORKSPACE / {currentPage.toUpperCase()}</div>
              <h2>{currentPage}</h2>
            </div>
          </div>
          <div className="owner-profile">
            <div className="owner-avatar">{(user?.email?.charAt(0) ?? 'S').toUpperCase()}</div>
            <div className="owner-profile-info">
              <strong>Hostel Staff</strong>
              <span>{user?.email ?? 'Staff account'}</span>
            </div>
            <button
              type="button"
              className="owner-logout"
              onClick={() => void signOut()}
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
