import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api";
import "./PayLaterOrders.css";

const money = value => Number(value || 0).toLocaleString("en-IN", { style: "currency", currency: "INR" });
const labels = { AWAITING_APPROVAL: "Awaiting dealer approval", APPROVED: "Approved - awaiting receipt", DECLINED: "Declined - switch to Pay now" };

export default function PayLaterOrders({ rows, dealerId }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(rows === undefined);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (rows !== undefined) return;
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/payments/bills");
      setOrders(response.data.credit_orders || []);
    } catch (error) {
      setError(error.response?.data?.message || "Unable to load Pay later orders.");
    } finally {
      setLoading(false);
    }
  }, [rows]);
  useEffect(() => { load(); }, [load]);
  const visible = (rows || orders).filter(order => !dealerId || order.dealer_id === dealerId);
  const approved = visible.filter(order => order.credit_decision === "APPROVED")
    .reduce((sum, order) => sum + Math.round(Number(order.total_amount) * 100), 0) / 100;
  return <section className="commerce-panel pay-later-orders" aria-labelledby="pay-later-orders-title">
    <header><div><h2 id="pay-later-orders-title">Pay later orders</h2><p>Approved purchases become outstanding after you confirm receipt. Track approval and delivery here.</p></div>
      {rows === undefined && <button className="commerce-secondary" onClick={load} disabled={loading}>Refresh orders</button>}
    </header>
    {error && <p className="commerce-error" role="alert">{error}</p>}
    {loading ? <p role="status">Loading Pay later orders...</p> : !error && <>
      <p>Approved, awaiting delivery <strong>{money(approved)}</strong></p>
      {!visible.length ? <p>No pending Pay later orders.</p> : <div className="pay-later-scroll"><table><thead><tr><th>Order</th><th>Distributor</th><th>Amount</th><th>Pay later status</th><th>Action</th></tr></thead><tbody>
        {visible.map(order => <tr key={order.id}><td>{order.order_number}</td><td>{order.distributor_name}</td><td>{money(order.total_amount)}</td><td>{labels[order.credit_decision]}</td><td><Link to={`/orders/${order.id}`}>{order.credit_decision === "DECLINED" ? "Review payment option" : "View order"}</Link></td></tr>)}
      </tbody></table></div>}
    </>}
  </section>;
}
