import reminderMoney from "../utils/reminderMoney";

export function ReminderReply({ reminder }) {
  if (reminder.response_type === "PAY_TOMORROW") {
    return <p>Will pay tomorrow{reminder.promised_date ? ` (promised date ${reminder.promised_date.slice(0, 10)})` : ""}.</p>;
  }
  if (reminder.response_type === "PAY_PARTIAL") {
    const label = reminder.payment_confirmed ? "Partial payment confirmed"
      : reminder.requires_payment_confirmation ? "Proposed partial payment" : "Partial payment reply";
    return <p>{label} · {reminderMoney(reminder.partial_amount)}</p>;
  }
  return null;
}

export default function PaymentReminderDetails({ reminder }) {
  if (reminder.amount_due == null) return null;
  return (
    <>
      <p>Current amount due <strong>{reminderMoney(reminder.amount_due)}</strong></p>
      {reminder.purchases?.length > 0 && (
        <details>
          <summary>View purchases on this balance</summary>
          <ul>
            {reminder.purchases.map(order => (
              <li key={order.id}>
                <strong>{order.order_number}</strong> · {reminderMoney(order.total_amount)}
                {order.items.length > 0 && <ul>{order.items.map((item, index) => (
                  <li key={index}>{item.name} · {Number(item.quantity)} {item.unit}</li>
                ))}</ul>}
              </li>
            ))}
          </ul>
        </details>
      )}
      <ReminderReply reminder={reminder} />
    </>
  );
}
