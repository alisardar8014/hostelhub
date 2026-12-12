import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  studentDashboardResponseSchema,
  type StudentDashboardResponse,
} from '@hostelhub/contracts';
import { apiClient } from '../api/instance';
import { useAuth } from '../auth/AuthProvider';

type DashboardData = StudentDashboardResponse['data'];

function money(paisa: number): string {
  return new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency: 'PKR',
    maximumFractionDigits: 2,
  }).format(paisa / 100);
}

function formatDate(value: string | null): string {
  if (!value) return 'Not specified';

  return new Date(value).toLocaleDateString('en-PK', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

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

export function StudentDashboardPage() {
  const { accessToken } = useAuth();

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    if (!accessToken) {
      setError('Your session is not ready. Please sign in again.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const result = await apiClient.get(
        '/students/me/dashboard',
        studentDashboardResponseSchema,
        accessToken,
      );

      setDashboard(result.data);
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return (
      <main className="owner-workspace">
        <p className="rooms-muted">Loading your student dashboard...</p>
      </main>
    );
  }

  if (error || !dashboard) {
    return (
      <main className="owner-workspace">
        <div className="rooms-error" role="alert">
          {error || 'Dashboard information could not be loaded.'}
          <button type="button" onClick={() => void loadDashboard()}>
            Retry
          </button>
        </div>
      </main>
    );
  }

  const { profile, stay, feeSummary } = dashboard;

  return (
    <main className="owner-workspace">
      <header className="rooms-page-header">
        <div>
          <p className="rooms-eyebrow">STUDENT WORKSPACE</p>
          <h1>Welcome, {profile.fullName}</h1>
          <p>Here is an overview of your hostel stay and fee account.</p>
        </div>
      </header>

      <section className="rooms-summary-grid">
        <article className="rooms-summary-card">
          <span>Total Fees</span>
          <strong>{money(feeSummary.totalFeesPaisa)}</strong>
        </article>

        <article className="rooms-summary-card">
          <span>Total Paid</span>
          <strong>{money(feeSummary.totalPaidPaisa)}</strong>
        </article>

        <article className="rooms-summary-card">
          <span>Outstanding Balance</span>
          <strong>{money(feeSummary.outstandingPaisa)}</strong>
        </article>

        <article className="rooms-summary-card">
          <span>Unpaid Fees</span>
          <strong>{feeSummary.unpaidCount}</strong>
        </article>
      </section>

      <section className="rooms-panel">
        <div className="rooms-section-heading">
          <div>
            <h2>My Profile</h2>
            <p>Your registered student information.</p>
          </div>
        </div>

        <div className="rooms-info-grid">
          <div>
            <span>Full Name</span>
            <strong>{profile.fullName}</strong>
          </div>

          <div>
            <span>Father Name</span>
            <strong>{profile.fatherName}</strong>
          </div>

          <div>
            <span>Phone</span>
            <strong>{profile.phone}</strong>
          </div>

          <div>
            <span>Email</span>
            <strong>{profile.email || 'Not provided'}</strong>
          </div>

          <div>
            <span>WhatsApp</span>
            <strong>{profile.whatsapp || 'Not provided'}</strong>
          </div>

          <div>
            <span>Resident Status</span>
            <strong>{profile.status}</strong>
          </div>

          <div>
            <span>Hostel</span>
            <strong>{profile.hostelName}</strong>
          </div>
        </div>
      </section>

      <section className="rooms-panel">
        <div className="rooms-section-heading">
          <div>
            <h2>My Hostel Stay</h2>
            <p>Your current room and admission details.</p>
          </div>
        </div>

        {stay ? (
          <div className="rooms-info-grid">
            <div>
              <span>Room Number</span>
              <strong>{stay.roomNumber}</strong>
            </div>

            <div>
              <span>Bed Number</span>
              <strong>{stay.bedNumber}</strong>
            </div>

            <div>
              <span>Floor</span>
              <strong>{stay.floor || 'Not specified'}</strong>
            </div>

            <div>
              <span>Admission Date</span>
              <strong>{formatDate(stay.admissionDate)}</strong>
            </div>

            <div>
              <span>Expected Checkout</span>
              <strong>{formatDate(stay.expectedCheckoutDate)}</strong>
            </div>
          </div>
        ) : (
          <p className="rooms-muted">No active hostel stay information is available.</p>
        )}
      </section>

      <section className="rooms-panel">
        <div className="rooms-section-heading">
          <div>
            <h2>Quick Access</h2>
            <p>View your financial records.</p>
          </div>
        </div>

        <div className="rooms-quick-actions">
          <Link className="rooms-back-link" to="/student/fees">
            View My Fees
          </Link>

          <Link className="rooms-back-link" to="/student/payments">
            Payment History
          </Link>
        </div>
      </section>
    </main>
  );
}
