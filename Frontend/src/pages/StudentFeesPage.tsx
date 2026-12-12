import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { studentFeesResponseSchema } from '@hostelhub/contracts';
import type { FeeRecord } from '@hostelhub/contracts';
import { apiClient } from '../api/instance';
import { useAuth } from '../auth/AuthProvider';

function money(paisa: number): string {
  return new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency: 'PKR',
    maximumFractionDigits: 2,
  }).format(paisa / 100);
}

function readable(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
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

export function StudentFeesPage() {
  const { accessToken } = useAuth();

  const [fees, setFees] = useState<FeeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadFees = useCallback(async () => {
    if (!accessToken) {
      setError('Your session is not ready. Please sign in again.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const result = await apiClient.get(
        '/students/me/fees',
        studentFeesResponseSchema,
        accessToken,
      );

      setFees(result.data.items);
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadFees();
  }, [loadFees]);

  const totalAmount = fees.reduce((sum, fee) => sum + fee.amountPaisa, 0);
  const totalPaid = fees.reduce((sum, fee) => sum + fee.paidAmountPaisa, 0);
  const totalBalance = fees.reduce((sum, fee) => sum + fee.balancePaisa, 0);

  return (
    <main className="owner-workspace">
      <header className="rooms-page-header">
        <div>
          <p className="rooms-eyebrow">STUDENT WORKSPACE</p>
          <h1>My Fees</h1>
          <p>View your hostel charges, payment status and outstanding balance.</p>
        </div>
        <Link className="rooms-back-link" to="/student">
          Back to Dashboard
        </Link>
      </header>

      <section className="rooms-summary-grid">
        <article className="rooms-summary-card">
          <span>Total Charges</span>
          <strong>{money(totalAmount)}</strong>
        </article>
        <article className="rooms-summary-card">
          <span>Total Paid</span>
          <strong>{money(totalPaid)}</strong>
        </article>
        <article className="rooms-summary-card">
          <span>Remaining Balance</span>
          <strong>{money(totalBalance)}</strong>
        </article>
        <article className="rooms-summary-card">
          <span>Fee Records</span>
          <strong>{fees.length}</strong>
        </article>
      </section>

      {error && (
        <div className="rooms-error" role="alert">
          {error}
          <button type="button" onClick={() => void loadFees()}>
            Retry
          </button>
        </div>
      )}

      <section className="rooms-panel">
        <div className="rooms-section-heading">
          <div>
            <h2>Fee Records</h2>
            <p>All charges associated with your student account.</p>
          </div>
        </div>

        {loading ? (
          <p className="rooms-muted">Loading your fee records...</p>
        ) : fees.length === 0 ? (
          <p className="rooms-muted">No fee records found.</p>
        ) : (
          <div className="rooms-table-wrap">
            <table className="rooms-table">
              <thead>
                <tr>
                  <th>Fee Title</th>
                  <th>Type</th>
                  <th>Billing Period</th>
                  <th>Amount</th>
                  <th>Paid</th>
                  <th>Balance</th>
                  <th>Due Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {fees.map((fee) => (
                  <tr key={fee._id}>
                    <td>{fee.title}</td>
                    <td>{readable(fee.feeType)}</td>
                    <td>{fee.billingPeriod}</td>
                    <td>{money(fee.amountPaisa)}</td>
                    <td>{money(fee.paidAmountPaisa)}</td>
                    <td>{money(fee.balancePaisa)}</td>
                    <td>{fee.dueDate}</td>
                    <td>
                      <span className={`rooms-status status-${fee.status}`}>
                        {readable(fee.status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
