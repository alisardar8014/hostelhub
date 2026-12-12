import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../auth/AuthProvider';

export function StudentLayout() {
  const { logout } = useAuth();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  const currentPage =
    location.pathname === '/student/fees'
      ? 'My Fees'
      : location.pathname === '/student/payments'
        ? 'Payment History'
        : 'Overview';

  async function handleLogout() {
    setLogoutError('');

    try {
      await logout();
    } catch {
      setLogoutError('Unable to sign out. Please try again.');
    }
  }

  const navItems = [
    { label: 'Overview', path: '/student', icon: '⌂', end: true },
    { label: 'My Fees', path: '/student/fees', icon: '▤', end: false },
    {
      label: 'Payment History',
      path: '/student/payments',
      icon: '↗',
      end: false,
    },
  ];

  return (
    <div className="owner-shell">
      {mobileMenuOpen && (
        <button
          type="button"
          className="owner-sidebar-overlay"
          aria-label="Close navigation menu"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside className={`owner-sidebar ${mobileMenuOpen ? 'owner-sidebar-open' : ''}`}>
        <div className="owner-brand">
          <div className="owner-brand-mark">H</div>
          <div>
            <strong>HostelHub</strong>
            <span>STUDENT PORTAL</span>
          </div>
        </div>

        <div className="owner-nav-label">STUDENT MENU</div>

        <nav className="owner-nav">
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.end}
              onClick={() => setMobileMenuOpen(false)}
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
            <strong>Need assistance?</strong>
            <p>Contact your hostel owner for support.</p>
          </div>

          <div className="owner-sidebar-version">HostelHub Student Portal</div>
        </div>
      </aside>

      <div className="owner-main">
        <header className="owner-topbar">
          <div className="owner-topbar-left">
            <button
              type="button"
              className="owner-menu-toggle"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
            >
              ☰
            </button>

            <div className="owner-breadcrumb">
              Student Portal <span>/</span> <strong>{currentPage}</strong>
            </div>
          </div>

          <div className="owner-profile">
            <div className="owner-avatar">S</div>

            <div className="owner-profile-info">
              <strong>Student</strong>
              <span>Student Account</span>
            </div>

            <button type="button" className="owner-logout" onClick={() => void handleLogout()}>
              Logout
            </button>
          </div>
        </header>

        {logoutError && (
          <div className="owner-layout-error" role="alert">
            {logoutError}
          </div>
        )}

        <div className="owner-layout-content">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
