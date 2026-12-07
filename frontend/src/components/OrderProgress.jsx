const stages = ["PLACED", "CONFIRMED", "DELIVERY_ASSIGNED", "OUT_FOR_DELIVERY", "DELIVERED"];
const labels = ["Placed", "Confirmed", "Assigned", "On the way", "Delivered"];
export default function OrderProgress({ status }) {
  if (status === "CANCELLED") return <p className="order-cancelled">This order was cancelled.</p>;
  const current = status === "DELIVERY_ATTEMPTED" ? 3 : stages.indexOf(status);
  return <ol className="order-tracker" aria-label="Order progress">{labels.map((label,index) => <li key={label} className={index <= current ? "complete" : ""} aria-current={index === current ? "step" : undefined}><span aria-hidden="true">{index < current ? "✓" : index + 1}</span><small>{index === 3 && status === "DELIVERY_ATTEMPTED" ? "Delivery attempted" : label}</small></li>)}</ol>;
}
