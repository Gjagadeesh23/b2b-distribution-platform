import { useCallback, useEffect, useState } from "react";
import api from "../services/api";
import "./DeliveryReceipt.css";

export default function DeliveryReceipt({ order, role, onUpdated }) {
  const [report, setReport] = useState(null);
  const [quantities, setQuantities] = useState({});
  const [recipient, setRecipient] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [dispatchConfirmed, setDispatchConfirmed] = useState(false);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [kind, setKind] = useState("NOT_RECEIVED");
  const [description, setDescription] = useState("");
  const [responses, setResponses] = useState({});
  const [resolved, setResolved] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/orders/${order.id}/receipt`);
      setReport(data);
      setQuantities(Object.fromEntries(data.items.map(item => [item.order_item_id, String(Math.round((Number(item.dispatched_quantity)-Number(item.received_quantity))*1000)/1000)])));
      setConfirmed(false);
      setRequestId(crypto.randomUUID());
      setError("");
    } catch (error) { setError(error.response?.data?.message || "Unable to load receipt."); }
    finally { setLoading(false); }
  }, [order.id]);
  useEffect(() => { load(); }, [load]);
  async function action(path, body, method = "post", refreshOrder = false) {
    setBusy(true); setError(""); setMessage("");
    try {
      const { data } = await api[method](`/orders/${order.id}/${path}`, body);
      setMessage(data.message);
      window.dispatchEvent(new Event("supplylane:delivery-updated"));
      await load();
      if (refreshOrder || data.complete) await onUpdated();
      return true;
    } catch (error) { setError(error.response?.data?.message || "The result is uncertain. Retry the same details or refresh to check recorded receipts."); return false; }
    finally { setBusy(false); }
  }
  async function receive(event) {
    event.preventDefault();
    await action("receipt", { request_id: requestId, recipient_name: recipient, confirmed,
      items: report.items.map(item => ({ order_item_id: item.order_item_id, quantity: Number(quantities[item.order_item_id]) })) });
  }
  async function issue(event) {
    event.preventDefault();
    if (await action("delivery-issues", { kind, description })) setDescription("");
  }
  const canDispatch = role === "DEALER" && ["CONFIRMED","DELIVERY_ASSIGNED","OUT_FOR_DELIVERY","DELIVERY_ATTEMPTED"].includes(order.status);
  const pending = report?.dispatch && !report.dispatch.confirmed_at;
  const openIssues = report?.issues.filter(item => item.status !== "RESOLVED") || [];
  return <section className="commerce-panel receipt-panel" aria-labelledby="receipt-title">
    <header><div><h2 id="receipt-title">Delivery &amp; receipt</h2><p>The dealer records dispatch. The shopkeeper checks the goods and confirms receipt here.</p></div><button className="commerce-secondary" onClick={load} disabled={busy || loading}>Refresh receipt</button></header>
    {error && <p className="commerce-error" role="alert">{error}</p>}{message && <p className="receipt-message" role="status">{message}</p>}
    {loading ? <p role="status">Loading delivery receipt...</p> : report && <>
      {!report.dispatch ? <>
        <p>{order.status === "DELIVERED" ? "This order was completed using the earlier delivery workflow." : canDispatch ? "Mark dispatched only after the goods leave the warehouse. The shopkeeper will receive a notification." : "Awaiting dealer confirmation and dispatch."}</p>
        {canDispatch && <form onSubmit={event => { event.preventDefault(); action("dispatch", {}, "post", true); }}><label className="receipt-check"><input type="checkbox" checked={dispatchConfirmed} onChange={event => setDispatchConfirmed(event.target.checked)} required disabled={busy}/>These goods have left the warehouse.</label><button className="commerce-primary" disabled={busy || !dispatchConfirmed}>Mark goods dispatched</button></form>}
      </> : <>
        <p><strong>{report.dispatch.confirmed_at ? "Receipt confirmed" : "Dispatched - awaiting shopkeeper confirmation"}</strong> · {new Date(report.dispatch.dispatched_at).toLocaleString("en-IN")}</p>
        {report.dispatch.confirmed_at && <p>Confirmed by {report.dispatch.recipient_name} on {new Date(report.dispatch.confirmed_at).toLocaleString("en-IN")}</p>}
        <form onSubmit={receive}>
          <div className="receipt-table-scroll"><table><thead><tr><th>Product</th><th>Dispatched</th><th>Received so far</th>{role === "SHOPKEEPER" && pending && <th>Received now</th>}</tr></thead><tbody>
            {report.items.map(item => <tr key={item.order_item_id}><td><strong>{item.product_name}</strong><small>{item.brand} · {item.unit}</small></td><td>{Number(item.dispatched_quantity)} {item.unit}</td><td>{Number(item.received_quantity)} {item.unit}</td>{role === "SHOPKEEPER" && pending && <td><input aria-label={`Newly received quantity of ${item.product_name}`} type="number" min="0" max={Math.round((Number(item.dispatched_quantity)-Number(item.received_quantity))*1000)/1000} step="0.001" value={quantities[item.order_item_id] ?? "0"} onChange={event => setQuantities(previous => ({ ...previous, [item.order_item_id]: event.target.value }))} required disabled={busy}/></td>}</tr>)}
          </tbody></table></div>
          {role === "SHOPKEEPER" && pending && <fieldset disabled={busy}>
            <p>Enter only the additional quantities received now. Exclude missing or damaged goods you have not accepted. The order stays open until all quantities are received and issues are resolved.</p>
            <label>Received by<input value={recipient} onChange={event => setRecipient(event.target.value)} maxLength={150} autoComplete="name" required/></label>
            <label className="receipt-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} required/>I checked the goods and confirm the quantities entered above.</label>
            {openIssues.length > 0 && <p>{openIssues.length} delivery issues are still open. Partial receipts can be saved while they are being resolved.</p>}
            <button className="commerce-primary" type="submit">{busy ? "Saving..." : "Confirm goods received"}</button>
          </fieldset>}
        </form>
        {role === "SHOPKEEPER" && <details className="receipt-issue-form"><summary>Goods not received / Report missing or damaged goods</summary><form onSubmit={issue}>
          <label>Issue<select value={kind} onChange={event => setKind(event.target.value)} disabled={busy}><option value="NOT_RECEIVED">Goods not received</option><option value="MISSING">Missing items or quantities</option><option value="DAMAGED">Damaged goods</option><option value="OTHER">Other delivery issue</option></select></label>
          <label>Affected products, quantities and details<textarea value={description} onChange={event => setDescription(event.target.value)} maxLength={2000} rows={3} required disabled={busy}/></label><button className="commerce-secondary" disabled={busy}>Send issue to dealer</button>
        </form></details>}
        {report.issues.length > 0 && <div className="receipt-issues"><h3>Delivery issues</h3>{report.issues.map(item => <article key={item.id}>
          <strong>{item.kind.replaceAll("_", " ")} · {item.status}</strong><p>{item.description}</p>{item.dealer_response && <p><strong>Dealer response</strong> {item.dealer_response}</p>}
          {role === "DEALER" && item.status !== "RESOLVED" && <form onSubmit={event => { event.preventDefault(); action(`delivery-issues/${item.id}`, { response: responses[item.id] || "" }, "patch"); }}><label>Resolution or next action<textarea required maxLength={2000} rows={2} value={responses[item.id] || ""} onChange={event => setResponses(previous => ({ ...previous, [item.id]: event.target.value }))} disabled={busy}/></label><button className="commerce-secondary" disabled={busy}>Send response</button></form>}
          {role === "SHOPKEEPER" && item.status !== "RESOLVED" && <form onSubmit={event => { event.preventDefault(); action(`delivery-issues/${item.id}`, { resolved: true }, "patch"); }}><label className="receipt-check"><input type="checkbox" checked={!!resolved[item.id]} onChange={event => setResolved(previous => ({ ...previous, [item.id]: event.target.checked }))} required disabled={busy}/>I confirm this issue has been resolved.</label><button className="commerce-secondary" disabled={busy}>Mark issue resolved</button></form>}
        </article>)}</div>}
        <details className="receipt-history"><summary>Delivery history</summary><ul>{report.events.map(item => <li key={item.id}><strong>{item.event_type.replaceAll("_", " ")}</strong> · {item.actor_role.toLowerCase()} · {new Date(item.created_at).toLocaleString("en-IN")}{item.detail?.description && <p>{item.detail.description}</p>}{item.detail?.response && <p>{item.detail.response}</p>}{item.detail?.items && <p>{item.detail.items.filter(row => Number(row.quantity) > 0).map(row => `${report.items.find(product => product.order_item_id === row.order_item_id)?.product_name || "Product"}: ${row.quantity}`).join(", ") || "Final receipt acknowledgement"}</p>}{item.detail?.recipient_name && <span> · Received by {item.detail.recipient_name}</span>}</li>)}</ul></details>
      </>}
    </>}
  </section>;
}
