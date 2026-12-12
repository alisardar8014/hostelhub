import { Link } from 'react-router';

export function StaffDashboardPage() {
  return (
    <main className="owner-workspace">
      <header className="rooms-page-header">
        <div>
          <p className="rooms-eyebrow">STAFF WORKSPACE</p>
          <h1>Welcome to Your Workspace</h1>
          <p>Manage resident information and access your assigned hostel operations.</p>
        </div>
      </header>

      <section className="rooms-summary-grid">
        <article className="rooms-summary-card">
          <span>Workspace</span>
          <strong>Staff</strong>
        </article>

        <article className="rooms-summary-card">
          <span>Available Module</span>
          <strong>Residents</strong>
        </article>
      </section>

      <section className="rooms-panel">
        <div className="rooms-section-heading">
          <div>
            <h2>Quick Access</h2>
            <p>Open the modules available in your staff workspace.</p>
          </div>
        </div>

        <div className="rooms-quick-actions">
          <Link className="rooms-back-link" to="/staff/residents">
            Manage Residents
          </Link>
        </div>
      </section>
    </main>
  );
}
