import { useEffect, useState } from "react";
import api from "../services/api";
import { ReminderReply } from "../components/PaymentReminderDetails";
import reminderMoney from "../utils/reminderMoney";
import { useAuth } from "../context/authState";
import "./PaymentReminders.css";

const timeFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});
const previewLimit = 3;
const statusLabels = {
  SCHEDULED: "Scheduled",
  SENT: "Awaiting reply",
  AWAITING_RESPONSE: "Awaiting reply",
  RESPONDED: "Replied",
  CANCELLED: "Cancelled",
};

function ConfirmPartialPayment({ accountId, reminder, onConfirmed }) {
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function confirm(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.post(`/payments/account/${accountId}/reminders/${reminder.response_id}/confirm-payment`, {
        transaction_reference: reference.trim(),
      });
      onConfirmed();
    } catch (error) {
      setError(error.response?.data?.message || "Could not confirm receipt of payment.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="reminder-confirm">
      <summary>Record received payment</summary>
      <form className="payment-form" onSubmit={confirm}>
        <label htmlFor={`reference-${reminder.id}`}>UPI transaction reference</label>
        <input id={`reference-${reminder.id}`} maxLength={100} value={reference} onChange={event => setReference(event.target.value)} required />
        <label className="reminder-confirm-check"><input type="checkbox" required /> I verified receipt of {reminderMoney(reminder.partial_amount)}.</label>
        <button className="commerce-primary" type="submit" disabled={saving}>{saving ? "Confirming…" : "Confirm payment received"}</button>
        {error && <p className="commerce-error" role="alert">{error}</p>}
      </form>
    </details>
  );
}

export default function PaymentReminders() {
  const { guest } = useAuth();
  const [accounts, setAccounts] = useState(null);
  const [accountId, setAccountId] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [history, setHistory] = useState([]);
  const [showAll, setShowAll] = useState(false);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const account = accounts?.find(item => item.id === accountId);

  useEffect(() => {
    const request = new AbortController();
    api.get("/payments/reminders/accounts", { signal: request.signal }).then(({ data }) => {
      setAccounts(data.accounts);
      setAccountId(current => current || data.accounts[0]?.id || "");
    }).catch(error => {
      if (!request.signal.aborted) setError(error.response?.data?.message || "Could not load credit accounts.");
    });
    return () => request.abort();
  }, [revision]);

  useEffect(() => {
    if (!accountId) return;
    const request = new AbortController();
    api.get(`/payments/account/${accountId}/notifications`, { signal: request.signal })
      .then(({ data }) => setHistory(data.notifications))
      .catch(error => {
        if (!request.signal.aborted) setError(error.response?.data?.message || "Could not load reminders.");
      });
    return () => request.abort();
  }, [accountId, revision]);

  async function schedule(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { data } = await api.post(`/payments/account/${accountId}/notifications`, {
        scheduled_at: new Date(`${scheduledAt}:00+05:30`).toISOString(),
      });
      setNotice(data.message);
      setScheduledAt("");
      setRevision(value => value + 1);
    } catch (error) {
      setError(error.response?.data?.message || "Could not schedule the reminder.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="page reminder-workspace">
      <header className="reminder-hero">
        <div><h1>Payment reminders</h1><p>Schedule in-app reminders for shopkeepers with outstanding credit.</p></div>
        <button className="commerce-secondary" type="button" onClick={() => setRevision(value => value + 1)}>Refresh replies</button>
      </header>
      {error && <p className="commerce-error" role="alert">{error}</p>}
      {notice && <p className="success-message" role="status">{notice}</p>}
      {!accounts && !error && <p role="status">Loading credit accounts…</p>}
      {accounts?.length === 0 && <p>No active shopkeeper credit accounts.</p>}
      {account && <div className="reminder-layout">
        <form className="reminder-panel reminder-schedule payment-form" onSubmit={schedule}>
          <h2>Schedule a reminder</h2>
          <label htmlFor="reminder-shop">Shopkeeper</label>
          <select id="reminder-shop" value={accountId} disabled={saving} onChange={event => {
            setHistory([]);
            setShowAll(false);
            setError("");
            setNotice("");
            setAccountId(event.target.value);
          }}>
            {accounts.map(item => <option key={item.id} value={item.id}>{item.shop_name}</option>)}
          </select>
          <div className="reminder-balance">
            <span>Outstanding balance</span>
            <strong>{reminderMoney(account.amount_due)}</strong>
          </div>
          <label htmlFor="reminder-time">Send time (India time)</label>
          <input id="reminder-time" type="datetime-local" value={scheduledAt} onChange={event => setScheduledAt(event.target.value)} required />
          <button type="submit" className="commerce-primary" disabled={guest || saving || Number(account.amount_due) <= 0}>
            {saving ? "Scheduling…" : "Schedule reminder"}
          </button>
        </form>
        <section className="reminder-panel reminder-history">
          <header className="reminder-history-heading">
            <h2>Scheduled reminders and replies</h2>
            {history.length > previewLimit && (
              <button className="commerce-secondary" type="button" aria-controls="reminder-history-list"
                aria-expanded={showAll} onClick={() => setShowAll(value => !value)}>
                {showAll ? "Show less" : `View all (${history.length})`}
              </button>
            )}
          </header>
          {history.length === 0 && <p>No reminders for this account.</p>}
          <div className="reminder-list" id="reminder-history-list">
            {(showAll ? history : history.slice(0, previewLimit)).map(reminder => {
              const status = reminder.payment_confirmed ? "PAID"
                : reminder.requires_payment_confirmation ? "PARTIAL" : reminder.status;
              const label = status === "PAID" ? "Payment confirmed"
                : status === "PARTIAL" ? "Partial payment proposed" : statusLabels[status] || status.replaceAll("_", " ");
              return (
              <article className="reminder-card" data-status={status} key={reminder.id}>
                <div className="reminder-card-heading">
                  <time dateTime={reminder.scheduled_at}>{timeFormat.format(new Date(reminder.scheduled_at))}</time>
                  <span className="reminder-status">{label}</span>
                </div>
                <div>
                  <ReminderReply reminder={reminder} />
                  {!guest && reminder.requires_payment_confirmation && !reminder.payment_confirmed && (
                    <ConfirmPartialPayment accountId={accountId} reminder={reminder} onConfirmed={() => {
                      setNotice("Partial payment confirmed and applied to the balance.");
                      setRevision(value => value + 1);
                    }} />
                  )}
                </div>
              </article>
              );
            })}
          </div>
        </section>
      </div>}
    </main>
  );
}
