import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  feeListResponseSchema,
  feeResponseSchema,
  paymentListResponseSchema,
  paymentResponseSchema,
  residentListResponseSchema,
  FEE_TYPES,
  PAYMENT_METHODS,
} from '@hostelhub/contracts';
import type { FeeRecord, PaymentRecord, ResidentRecord } from '@hostelhub/contracts';
import { apiClient } from '../api/instance';
import { useAuth } from '../auth/AuthProvider';

type FeeType = (typeof FEE_TYPES)[number];
type PaymentMethod = (typeof PAYMENT_METHODS)[number];

function readable(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function messageOf(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  )
    return error.message;

  return 'Something went wrong. Please try again.';
}

function today(): string {
  const date = new Date();
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function money(paisa: number): string {
  return new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency: 'PKR',
    maximumFractionDigits: 2,
  }).format(paisa / 100);
}

export function FeesPage() {
  const { accessToken, logout } = useAuth();

  const [fees, setFees] = useState<FeeRecord[]>([]);
  const [residents, setResidents] = useState<ResidentRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState('all');
  const [selectedFee, setSelectedFee] = useState<FeeRecord | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const [feeForm, setFeeForm] = useState({
    residentId: '',
    feeType: 'monthly_rent' as FeeType,
    title: 'Monthly Rent',
    billingPeriod: new Date().toISOString().slice(0, 7),
    amount: '',
    dueDate: today(),
    notes: '',
  });

  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    paymentDate: today(),
    method: 'cash' as PaymentMethod,
    reference: '',
    notes: '',
  });

  const loadData = useCallback(async () => {
    if (!accessToken) {
      setError('Your session is not ready. Please sign in again.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const [feeResult, residentResult] = await Promise.all([
        apiClient.get('/fees', feeListResponseSchema, accessToken),
        apiClient.get('/residents', residentListResponseSchema, accessToken),
      ]);

      setFees(feeResult.data.items);
      setResidents(residentResult.data.items);
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const residentById = useMemo(
    () => new Map(residents.map((resident) => [resident._id, resident])),
    [residents],
  );

  const visibleFees = useMemo(
    () => (filter === 'all' ? fees : fees.filter((fee) => fee.status === filter)),
    [fees, filter],
  );

  const totalOutstanding = fees.reduce((sum, fee) => sum + fee.balancePaisa, 0);
  const totalCollected = fees.reduce((sum, fee) => sum + fee.paidAmountPaisa, 0);
  const overdueCount = fees.filter((fee) => fee.status === 'overdue').length;

  async function createFee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken) return;

    setSaving(true);
    setError('');
    setNotice('');

    try {
      await apiClient.post(
        '/fees',
        feeResponseSchema,
        {
          residentId: feeForm.residentId,
          feeType: feeForm.feeType,
          title: feeForm.title.trim(),
          billingPeriod: feeForm.billingPeriod,
          amountPaisa: Math.round(Number(feeForm.amount) * 100),
          dueDate: feeForm.dueDate,
          notes: feeForm.notes.trim() || undefined,
        },
        accessToken,
      );

      setNotice('Fee created successfully.');
      setFeeForm((current) => ({
        ...current,
        title: current.feeType === 'monthly_rent' ? 'Monthly Rent' : '',
        amount: '',
        notes: '',
      }));
      await loadData();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setSaving(false);
    }
  }

  async function loadPayments(fee: FeeRecord) {
    if (!accessToken) return;

    setSelectedFee(fee);
    setPayments([]);
    setError('');

    try {
      const result = await apiClient.get(
        `/fees/${fee._id}/payments`,
        paymentListResponseSchema,
        accessToken,
      );
      setPayments(result.data.items);
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  async function recordPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || !selectedFee) return;

    setSaving(true);
    setError('');
    setNotice('');

    try {
      await apiClient.post(
        `/fees/${selectedFee._id}/payments`,
        paymentResponseSchema,
        {
          amountPaisa: Math.round(Number(paymentForm.amount) * 100),
          paymentDate: new Date(`${paymentForm.paymentDate}T12:00:00`).toISOString(),
          method: paymentForm.method,
          reference: paymentForm.reference.trim() || undefined,
          notes: paymentForm.notes.trim() || undefined,
        },
        accessToken,
      );

      setNotice('Payment recorded successfully.');
      setPaymentForm({
        amount: '',
        paymentDate: today(),
        method: 'cash',
        reference: '',
        notes: '',
      });
      setSelectedFee(null);
      setPayments([]);
      await loadData();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setSaving(false);
    }
  }

  async function cancelFee(fee: FeeRecord) {
    if (!accessToken) return;
    if (!window.confirm(`Cancel "${fee.title}"? This action cannot be undone.`)) return;

    setSaving(true);
    setError('');
    setNotice('');

    try {
      await apiClient.post(`/fees/${fee._id}/cancel`, feeResponseSchema, {}, accessToken);
      setNotice('Fee cancelled.');
      await loadData();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <main className="owner-workspace">
      <header className="rooms-page-header">
        <div>
          <p className="rooms-eyebrow">HOSTELHUB OWNER WORKSPACE</p>
          <h1>Fees & Payments</h1>
          <p>Manage resident charges, payments and outstanding balances.</p>
        </div>
        <div className="rooms-row-actions">
          <Link className="rooms-back-link" to="/owner">
            Back to Dashboard
          </Link>
          <button
            className="rooms-back-link"
            type="button"
            onClick={() => void handleLogout()}
            disabled={loggingOut}
          >
            {loggingOut ? 'Signing out...' : 'Logout'}
          </button>
        </div>
      </header>

      <section className="rooms-summary-grid">
        <article className="rooms-summary-card">
          <span>Total Fees</span>
          <strong>{fees.length}</strong>
        </article>
        <article className="rooms-summary-card">
          <span>Collected</span>
          <strong>{money(totalCollected)}</strong>
        </article>
        <article className="rooms-summary-card">
          <span>Outstanding</span>
          <strong>{money(totalOutstanding)}</strong>
        </article>
        <article className="rooms-summary-card">
          <span>Overdue Fees</span>
          <strong>{overdueCount}</strong>
        </article>
      </section>

      {error && (
        <div className="rooms-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="rooms-success" role="status">
          {notice}
        </div>
      )}

      <section className="rooms-panel">
        <div className="rooms-section-heading">
          <div>
            <h2>Create Fee</h2>
            <p>Generate a fee for an existing resident.</p>
          </div>
        </div>

        <form className="rooms-form-grid" onSubmit={(event) => void createFee(event)}>
          <label>
            Resident
            <select
              required
              value={feeForm.residentId}
              onChange={(event) => setFeeForm({ ...feeForm, residentId: event.target.value })}
            >
              <option value="">Select resident</option>
              {residents.map((resident) => (
                <option key={resident._id} value={resident._id}>
                  {resident.fullName}
                </option>
              ))}
            </select>
          </label>

          <label>
            Fee Type
            <select
              value={feeForm.feeType}
              onChange={(event) => {
                const feeType = event.target.value as FeeType;
                setFeeForm({
                  ...feeForm,
                  feeType,
                  title: feeType === 'monthly_rent' ? 'Monthly Rent' : '',
                });
              }}
            >
              {FEE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {readable(type)}
                </option>
              ))}
            </select>
          </label>

          <label>
            Fee Title
            <input
              required
              maxLength={120}
              value={feeForm.title}
              onChange={(event) => setFeeForm({ ...feeForm, title: event.target.value })}
              placeholder="e.g. November Rent"
            />
          </label>

          <label>
            Billing Period
            <input
              type="month"
              required
              value={feeForm.billingPeriod}
              onChange={(event) => setFeeForm({ ...feeForm, billingPeriod: event.target.value })}
            />
          </label>

          <label>
            Amount (PKR)
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={feeForm.amount}
              onChange={(event) => setFeeForm({ ...feeForm, amount: event.target.value })}
              placeholder="15000"
            />
          </label>

          <label>
            Due Date
            <input
              type="date"
              required
              value={feeForm.dueDate}
              onChange={(event) => setFeeForm({ ...feeForm, dueDate: event.target.value })}
            />
          </label>

          <label className="rooms-form-wide">
            Notes (optional)
            <textarea
              rows={2}
              value={feeForm.notes}
              onChange={(event) => setFeeForm({ ...feeForm, notes: event.target.value })}
            />
          </label>

          <div className="rooms-form-actions">
            <button
              className="rooms-primary-button"
              type="submit"
              disabled={saving || residents.length === 0}
            >
              {saving ? 'Saving...' : 'Create Fee'}
            </button>
          </div>
        </form>
        {residents.length === 0 && !loading && (
          <p className="rooms-muted">Add a resident before creating fees.</p>
        )}
      </section>

      <section className="rooms-panel">
        <div className="rooms-section-heading">
          <div>
            <h2>Fee Records</h2>
            <p>Review charges, record payments and track balances.</p>
          </div>
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            aria-label="Filter fees"
          >
            <option value="all">All statuses</option>
            <option value="unpaid">Unpaid</option>
            <option value="partially_paid">Partially Paid</option>
            <option value="paid">Paid</option>
            <option value="overdue">Overdue</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        {loading ? (
          <p className="rooms-muted">Loading fee records...</p>
        ) : visibleFees.length === 0 ? (
          <p className="rooms-muted">No fee records found.</p>
        ) : (
          <div className="rooms-table-wrap">
            <table className="rooms-table">
              <thead>
                <tr>
                  <th>Resident</th>
                  <th>Fee</th>
                  <th>Period</th>
                  <th>Amount</th>
                  <th>Paid</th>
                  <th>Balance</th>
                  <th>Due Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleFees.map((fee) => (
                  <tr key={fee._id}>
                    <td>
                      {fee.residentName || residentById.get(fee.residentId)?.fullName || 'Resident'}
                    </td>
                    <td>{fee.title}</td>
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
                    <td>
                      <div className="rooms-row-actions">
                        {fee.status !== 'cancelled' && fee.status !== 'paid' && (
                          <button
                            type="button"
                            className="rooms-small-button"
                            onClick={() => {
                              setPaymentForm({
                                amount: (fee.balancePaisa / 100).toFixed(2),
                                paymentDate: today(),
                                method: 'cash',
                                reference: '',
                                notes: '',
                              });
                              void loadPayments(fee);
                            }}
                          >
                            Record Payment
                          </button>
                        )}
                        <button
                          type="button"
                          className="rooms-small-button"
                          onClick={() => void loadPayments(fee)}
                        >
                          History
                        </button>
                        {fee.paidAmountPaisa === 0 && fee.status !== 'cancelled' && (
                          <button
                            type="button"
                            className="rooms-small-button"
                            disabled={saving}
                            onClick={() => void cancelFee(fee)}
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedFee && (
        <section className="rooms-panel">
          <div className="rooms-section-heading">
            <div>
              <h2>{selectedFee.title} — Payment Details</h2>
              <p>Balance: {money(selectedFee.balancePaisa)}</p>
            </div>
            <button
              type="button"
              className="rooms-back-link"
              onClick={() => {
                setSelectedFee(null);
                setPayments([]);
              }}
            >
              Close
            </button>
          </div>

          {selectedFee.status !== 'paid' && selectedFee.status !== 'cancelled' && (
            <form className="rooms-form-grid" onSubmit={(event) => void recordPayment(event)}>
              <label>
                Payment Amount (PKR)
                <input
                  type="number"
                  min="0.01"
                  max={(selectedFee.balancePaisa / 100).toFixed(2)}
                  step="0.01"
                  required
                  value={paymentForm.amount}
                  onChange={(event) =>
                    setPaymentForm({ ...paymentForm, amount: event.target.value })
                  }
                />
              </label>
              <label>
                Payment Date
                <input
                  type="date"
                  required
                  value={paymentForm.paymentDate}
                  onChange={(event) =>
                    setPaymentForm({ ...paymentForm, paymentDate: event.target.value })
                  }
                />
              </label>
              <label>
                Payment Method
                <select
                  value={paymentForm.method}
                  onChange={(event) =>
                    setPaymentForm({ ...paymentForm, method: event.target.value as PaymentMethod })
                  }
                >
                  {PAYMENT_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {readable(method)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Reference (optional)
                <input
                  value={paymentForm.reference}
                  onChange={(event) =>
                    setPaymentForm({ ...paymentForm, reference: event.target.value })
                  }
                  placeholder="Transaction ID / receipt number"
                />
              </label>
              <label className="rooms-form-wide">
                Notes (optional)
                <textarea
                  rows={2}
                  value={paymentForm.notes}
                  onChange={(event) =>
                    setPaymentForm({ ...paymentForm, notes: event.target.value })
                  }
                />
              </label>
              <div className="rooms-form-actions">
                <button className="rooms-primary-button" type="submit" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Payment'}
                </button>
              </div>
            </form>
          )}

          <h3>Payment History</h3>
          {payments.length === 0 ? (
            <p className="rooms-muted">No payments recorded for this fee yet.</p>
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
                      <td>{new Date(payment.paymentDate).toLocaleDateString()}</td>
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
      )}
    </main>
  );
}
