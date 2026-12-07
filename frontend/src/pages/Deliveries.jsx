import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api";
import "./Deliveries.css";

const money = value => Number(value || 0).toLocaleString("en-IN", { style: "currency", currency: "INR" });
export default function Deliveries() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("ready");
  const [selected, setSelected] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const dialog = useRef(null);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      let page = 1;
      let pages = 1;
      const all = [];
      do {
        const { data } = await api.get("/orders/dealer", { params: { page, limit: 100 } });
        all.push(...data.orders);
        pages = data.pagination.total_pages;
        page += 1;
      } while (page <= pages);
      setOrders(all);
    } catch (error) { setError(error.response?.data?.message || "Unable to load deliveries."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (selected) { setConfirmed(false); dialog.current.showModal(); } }, [selected]);
  async function dispatch(event) {
    event.preventDefault();
    if (!confirmed) return;
    setBusy(true); setError("");
    try {
      const { data } = await api.post(`/orders/${selected.id}/dispatch`);
      setMessage(data.message);
      dialog.current.close();
      window.dispatchEvent(new Event("supplylane:delivery-updated"));
      setFilter("waiting");
      await load();
    } catch (error) { setError(error.response?.data?.message || "Unable to record dispatch. Retry safely after checking the order."); }
    finally { setBusy(false); }
  }
  const ready = orders.filter(order => !order.dispatch_id && ["CONFIRMED","DELIVERY_ASSIGNED","OUT_FOR_DELIVERY","DELIVERY_ATTEMPTED"].includes(order.status));
  const waiting = orders.filter(order => order.dispatch_id && !order.receipt_confirmed_at);
  const issues = orders.filter(order => Number(order.open_delivery_issues) > 0);
  const delivered = orders.filter(order => order.status === "DELIVERED");
  const groups = { ready, waiting, issues, delivered };
  const labels = { ready: "Ready to dispatch", waiting: "Awaiting receipt", issues: "Delivery issues", delivered: "Delivered" };
  return <div className="page deliveries-page">
    <header className="page-header"><div><p className="commerce-kicker">DISTRIBUTOR WORKSPACE</p><h1>Deliveries</h1><p>Record warehouse dispatch. Shopkeepers confirm goods received in their portal.</p></div><button className="commerce-secondary" onClick={load} disabled={loading || busy}>Refresh</button></header>
    {error && <p className="commerce-error" role="alert">{error}</p>}{message && <p className="receipt-message" role="status">{message}</p>}
    <div className="dispatch-summary">{Object.keys(groups).map(key => <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}><span>{labels[key]}</span><strong>{groups[key].length}</strong></button>)}</div>
    <section className="delivery-section" aria-busy={loading}><div className="section-header"><h2>{labels[filter]}</h2><Link to="/dealer-orders">View all orders</Link></div>
      {loading ? <p role="status">Loading deliveries...</p> : !groups[filter].length ? <p className="empty-state">No orders in this queue.</p> : <div className="delivery-list">{groups[filter].map(order => <article className="delivery-card" key={order.id}>
        <div className="delivery-card-header"><strong className="delivery-order-number">{order.order_number}</strong><span className="delivery-status">{order.receipt_confirmed_at || order.status === "DELIVERED" ? "Delivered" : order.dispatch_id ? "Awaiting shopkeeper receipt" : "Ready to dispatch"}</span></div>
        <div className="delivery-details-grid"><div className="delivery-detail"><span>Shopkeeper</span><strong>{order.shop_name}</strong></div><div className="delivery-detail"><span>Order value</span><strong>{money(order.total_amount)}</strong></div><div className="delivery-detail"><span>Payment</span><strong>{order.payment_method === "CREDIT" ? "Approved Pay later" : order.payment_status === "PAID" ? "Paid" : "Unpaid UPI"}</strong></div><div className="delivery-detail"><span>Dispatch date</span><strong>{order.dispatched_at ? new Date(order.dispatched_at).toLocaleString("en-IN") : "Not recorded"}</strong></div></div>
        {Number(order.open_delivery_issues) > 0 && <p role="status">{order.open_delivery_issues} open delivery issues need a response.</p>}
        <div className="delivery-card-actions">{!order.dispatch_id && order.status !== "DELIVERED" && <button className="commerce-primary" onClick={() => setSelected(order)} disabled={busy}>Mark goods dispatched</button>}<Link className="commerce-secondary" to={`/orders/${order.id}`}>View receipt &amp; history</Link></div>
      </article>)}</div>}
    </section>
    <dialog ref={dialog} className="commerce-dialog" aria-labelledby="dispatch-dialog-title" onCancel={event => { if (busy) event.preventDefault(); }} onClose={() => setSelected(null)}><form onSubmit={dispatch}>
      <h2 id="dispatch-dialog-title">Confirm goods dispatched</h2><p>{selected?.order_number} · {selected?.shop_name}</p><p>Warehouse stock will move to outbound goods. The shopkeeper will be notified to confirm receipt.</p>
      <label className="dispatch-confirm"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} required disabled={busy}/>These goods have left the warehouse.</label>
      {error && <p className="commerce-error" role="alert">{error}</p>}<div className="dialog-actions"><button type="button" onClick={() => dialog.current.close()} disabled={busy}>Cancel</button><button className="commerce-primary" disabled={busy || !confirmed}>{busy ? "Recording..." : "Confirm dispatch"}</button></div>
    </form></dialog>
  </div>;
}
