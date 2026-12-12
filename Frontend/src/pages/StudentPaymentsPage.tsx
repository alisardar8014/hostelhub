import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { studentPaymentsResponseSchema } from '@hostelhub/contracts';
import type { PaymentRecord } from '@hostelhub/contracts';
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

export function StudentPaymentsPage() {
  const { accessToken } = useAuth();

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadPayments = useCallback(async () => {
    if (!accessToken) {
      setError('Your session is not ready. Please sign in again.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const result = await apiClient.get(
        '/students/me/payments',
        studentPaymentsResponseSchema,
        accessToken,
      );

      setPayments(result.data.items);
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const totalPaid = payments.reduce((sum, payment) => sum + payment.amountPaisa, 0);

  return (
    <main className="owner-workspace">
      <header className="rooms-page-header">
        <div>
          <p className="rooms-eyebrow">STUDENT WORKSPACE</p>
          <h1>Payment History</h1>
          <p>Review payments recorded against your hostel fees.</p>
        </div>

        <Link className="rooms-back-link" to="/student">
          Back to Dashboard
        </Link>
      </header>

      <section className="rooms-summary-grid">
        <article className="rooms-summary-card">
          <span>Total Payments</span>
          <strong>{payments.length}</strong>
        </article>

        <article className="rooms-summary-card">
          <span>Total Paid</span>
          <strong>{money(totalPaid)}</strong>
        </article>
      </section>

      {error && (
        <div className="rooms-error" role="alert">
          {error}
          <button type="button" onClick={() => void loadPayments()}>
            Retry
          </button>
        </div>
      )}

      <section className="rooms-panel">
        <div className="rooms-section-heading">
          <div>
            <h2>Payment Records</h2>
            <p>Your recorded payment transactions.</p>
          </div>
        </div>

        {loading ? (
          <p className="rooms-muted">Loading payment history...</p>
        ) : payments.length === 0 ? (
          <p className="rooms-muted">No payments found.</p>
        ) : (
          <div className="rooms-table-wrap">
            <table className="rooms-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Method</th>
                  <th>Reference</th>
                  <th>Notes</th>
                </tr>
              </thead>

              <tbody>
                {payments.map((payment) => (
                  <tr key={payment._id}>
                    <td>
                      {new Date(payment.paymentDate).toLocaleDateString('en-PK', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>

                    <td>{money(payment.amountPaisa)}</td>
                    <td>{readable(payment.method)}</td>
                    <td>{payment.reference || '—'}</td>
                    <td>{payment.notes || '—'}</td>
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
