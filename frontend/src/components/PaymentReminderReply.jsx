import { useState } from "react";
import api from "../services/api";

export default function PaymentReminderReply({ reminder, onReplied }) {
  const [partial, setPartial] = useState(false);
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function reply(type) {
    setSaving(true);
    setError("");
    try {
      const { data } = await api.post(`/payments/reminders/${reminder.id}/reply`, {
        response_type: type,
        ...(type === "PAY_PARTIAL" ? { partial_amount: amount } : {}),
      });
      await onReplied(data);
    } catch (error) {
      setError(error.response?.data?.message || "Could not send your reply.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <button className="commerce-secondary" type="button" disabled={saving} onClick={() => reply("PAY_TOMORROW")}>
        Pay tomorrow
      </button>{" "}
      <button className="commerce-secondary" type="button" disabled={saving} aria-expanded={partial} onClick={() => setPartial(value => !value)}>
        Partial payment
      </button>
      {partial && (
        <form className="payment-form" onSubmit={event => { event.preventDefault(); reply("PAY_PARTIAL"); }}>
          <label htmlFor={`partial-${reminder.id}`}>Amount you can pay (₹)</label>
          <input id={`partial-${reminder.id}`} type="number" min="0.01" step="0.01"
            max={Math.max(0, (Math.round(Number(reminder.amount_due) * 100) - 1) / 100)}
            value={amount} onChange={event => setAmount(event.target.value)} required />
          <p>Your distributor receives the proposal. Your balance changes after payment is confirmed.</p>
          <button className="commerce-primary" type="submit" disabled={saving}>Send partial payment proposal</button>
        </form>
      )}
      {error && <p className="commerce-error" role="alert">{error}</p>}
    </div>
  );
}
