import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api";
import "./RestockPage.css";

const states = ["PENDING", "APPROVED", "COMPLETED", "REJECTED", "CANCELLED"];
const date = value => value ? new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
const wholeQuantity = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 && Number(value) <= 1000000;
const labels = { create: "Request restock", approve: "Approve request", reject: "Reject request", cancel: "Cancel request", complete: "Confirm stock received" };

export default function RestockPage({ distributor = false }) {
  const [requests, setRequests] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [action, setAction] = useState(null);
  const [selection, setSelection] = useState("");
  const [quantity, setQuantity] = useState("");
  const [notes, setNotes] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const dialog = useRef(null);
  const sequence = useRef(0);

  const load = useCallback(async () => {
    const current = ++sequence.current;
    setLoading(true); setError(""); setCatalogError("");
    const results = await Promise.allSettled([api.get("/restock"), ...(!distributor ? [api.get("/dealer-products/my-shopkeeper-products")] : [])]);
    if (current !== sequence.current) return;
    if (results[0].status === "fulfilled") setRequests(results[0].value.data.restock_requests || []);
    else setError(results[0].reason.response?.data?.message || "Unable to load requests. Please try again.");
    if (!distributor) {
      if (results[1].status === "fulfilled") setProducts(results[1].value.data.shopkeeper_products || []);
      else { setProducts([]); setCatalogError("We could not load your distributor products. Refresh to try again."); }
    }
    setLoading(false);
  }, [distributor]);
  const cancelPendingLoad = useCallback(() => { sequence.current++; }, []);
  useEffect(() => { load(); return cancelPendingLoad; }, [load, cancelPendingLoad]);
  useEffect(() => { if (action) dialog.current?.showModal(); }, [action]);

  const visible = useMemo(() => requests.filter(request => (!status || request.status === status) && [request.product_name, request.distributor_name, request.shop_name, request.id, request.brand].join(" ").toLowerCase().includes(search.toLowerCase().trim())), [requests, status, search]);
  const counts = states.map(value => requests.filter(request => request.status === value).length);
  const open = (type, request = null) => {
    setActionError(""); setSelection(""); setQuantity(type === "approve" ? String(request.requested_quantity) : ""); setNotes(""); setReason(""); setAction({ type, request });
  };
  const close = () => { if (!saving) { dialog.current?.close(); setAction(null); } };
  const submit = async event => {
    event.preventDefault();
    if (saving) return;
    const { type, request } = action;
    if (["create", "approve"].includes(type) && !wholeQuantity(quantity)) { setActionError("Enter a whole-number quantity between 1 and 1,000,000."); return; }
    if (type === "approve" && Number(quantity) > Number(request.requested_quantity)) { setActionError("Approved quantity cannot exceed the requested quantity."); return; }
    if (type === "reject" && !reason.trim()) { setActionError("Tell the shopkeeper why this request cannot be fulfilled."); return; }
    setSaving(true); setActionError("");
    try {
      let response;
      if (type === "create") {
        const product = products.find(item => `${item.dealer_shopkeeper_id}:${item.dealer_product_id}` === selection);
        if (!product) { setActionError("Select a product and distributor."); return; }
        response = await api.post("/restock", { dealer_shopkeeper_id: product.dealer_shopkeeper_id, dealer_product_id: product.dealer_product_id, requested_quantity: Number(quantity), notes: notes.trim() });
      } else response = await api.patch(`/restock/${request.id}/${type}`, type === "approve" ? { approved_quantity: Number(quantity) } : type === "reject" ? { rejection_reason: reason.trim() } : {});
      dialog.current.close(); setAction(null); setNotice(response.data.message); await load();
    } catch (err) { setActionError(err.response?.data?.message || "Unable to save this request. Please try again."); }
    finally { setSaving(false); }
  };

  return <div className="page restock-workspace">
    <header className="commerce-heading"><div><p className="commerce-kicker">STOCK REPLENISHMENT</p><h1>{distributor ? "Incoming restock requests" : "Your restock requests"}</h1><p>{distributor ? "Review demand from your shops and replenish your catalog stock." : "Ask your distributors to replenish products you need."}</p></div><div className="restock-toolbar"><button className="commerce-secondary" onClick={load} disabled={loading || saving}>{loading ? "Loading…" : "Refresh"}</button>{!distributor && <button className="commerce-primary" onClick={() => open("create")} disabled={loading || !!catalogError || !products.length}>+ New request</button>}</div></header>
    <div className="restock-explainer"><strong>How it works</strong><p>{distributor ? "Approve all or part of a request to mark stock as incoming. Confirm receipt only when that stock arrives at your warehouse; it then becomes available to order." : "Send a request → your distributor reviews it → stock arrives at their warehouse → you can place an order. A restock request is not a purchase order or a delivery to your shop."}</p></div>
    <div className="restock-summary" aria-label="Request counts">{states.map((value,index) => <button key={value} className={status === value ? "selected" : ""} aria-pressed={status === value} onClick={() => setStatus(status === value ? "" : value)}><span>{value === "APPROVED" ? "Incoming stock" : value.charAt(0) + value.slice(1).toLowerCase()}</span><strong>{counts[index]}</strong></button>)}</div>
    {notice && <div className="restock-success" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notification">×</button></div>}
    {catalogError && <div className="restock-warning" role="alert">{catalogError}<button onClick={load}>Retry</button></div>}
    {!distributor && !loading && !catalogError && !products.length && <div className="restock-warning">No products are linked to an active distributor yet. An active distributor relationship is required to request stock.</div>}
    <div className="restock-filters"><label><span className="sr-only">Search requests</span><input type="search" maxLength={100} placeholder={distributor ? "Search products or shops…" : "Search products or distributors…"} value={search} onChange={event => setSearch(event.target.value)} /></label><label><span className="sr-only">Status</span><select value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option>{[...states, "IN_TRANSIT", "RECEIVED"].map(value => <option key={value}>{value}</option>)}</select></label><span>{visible.length} {visible.length === 1 ? "request" : "requests"}</span>{(search || status) && <button onClick={() => { setSearch(""); setStatus(""); }}>Clear filters</button>}</div>
    {error ? <div className="commerce-error" role="alert">{error}<button onClick={load}>Retry</button></div> : loading ? <div className="restock-empty" role="status">Loading requests…</div> : !visible.length ? <div className="restock-empty"><h2>{requests.length ? "No matching requests" : "No requests yet"}</h2><p>{requests.length ? "Try another search or clear your filters." : distributor ? "Requests from your shopkeepers will appear here." : "Choose a product and distributor to send your first restock request."}</p>{!distributor && <Link to="/products">Browse products →</Link>}</div> : <div className="restock-request-grid">{visible.map(request => <article className="restock-request" key={request.id}>
      <div className="restock-request-top"><span title={request.id}>REQUEST #{request.id.slice(0,8).toUpperCase()}</span><span className={`restock-state ${request.status.toLowerCase()}`}>{request.status === "APPROVED" ? "APPROVED · INCOMING" : request.status.replaceAll("_", " ")}</span></div>
      <div className="restock-request-body"><h2>{request.product_name || "Product"}</h2><p className="restock-party">{distributor ? request.shop_name : request.distributor_name}{request.brand ? ` · ${request.brand}` : ""}</p>
        <div className="restock-amounts"><div><small>Requested</small><strong>{Number(request.requested_quantity).toLocaleString("en-IN")} <span>units</span></strong></div><div><small>Approved</small><strong>{request.approved_quantity == null ? "Awaiting review" : `${Number(request.approved_quantity).toLocaleString("en-IN")} units`}</strong></div></div>
        {request.approved_quantity != null && Number(request.approved_quantity) < Number(request.requested_quantity) && <p className="restock-warning">Partially approved: {Number(request.requested_quantity) - Number(request.approved_quantity)} units were not approved. They are not automatically requested again.</p>}
        {request.notes && <p className="restock-note"><strong>Your shop's note:</strong> {request.notes}</p>}
        {request.rejection_reason && <p className="restock-reason"><strong>Distributor's reason:</strong> {request.rejection_reason}</p>}
        <dl className="restock-timeline"><div><dt>Requested</dt><dd>{date(request.requested_at || request.created_at)}</dd></div>{request.approved_at && <div><dt>Approved</dt><dd>{date(request.approved_at)}</dd></div>}{request.completed_at && <div><dt>Stock received</dt><dd>{date(request.completed_at)}</dd></div>}{["CANCELLED", "REJECTED"].includes(request.status) && <div><dt>{request.status === "CANCELLED" ? "Cancelled" : "Rejected"}</dt><dd>{date(request.updated_at)}</dd></div>}</dl>
        {request.status === "COMPLETED" && <p className="restock-completed">Stock has been added to the distributor's inventory.{!distributor && <> <Link to="/products">Check availability & order →</Link></>}</p>}
      </div><div className="restock-request-actions">{distributor && request.status === "PENDING" && <><button className="commerce-secondary" onClick={() => open("reject",request)}>Reject</button><button className="commerce-primary" onClick={() => open("approve",request)}>Review & approve</button></>}{distributor && request.status === "APPROVED" && <button className="commerce-primary" onClick={() => open("complete",request)}>Confirm stock received</button>}{!distributor && request.status === "PENDING" && <button className="commerce-secondary" onClick={() => open("cancel",request)}>Cancel request</button>}{!distributor && ["APPROVED", "IN_TRANSIT"].includes(request.status) && <span>Waiting for your distributor to receive stock.</span>}</div>
    </article>)}</div>}
    <dialog ref={dialog} className="commerce-dialog restock-dialog" aria-labelledby="restock-dialog-title" onCancel={event => { if (saving) event.preventDefault(); else setAction(null); }} onClose={() => setAction(null)}><form onSubmit={submit}><p className="commerce-kicker">RESTOCK REQUEST</p><h2 id="restock-dialog-title">{labels[action?.type]}</h2>{action?.request && <p>{action.request.product_name} · {action.request.shop_name || action.request.distributor_name}</p>}
      {action?.type === "create" && <><label htmlFor="restock-product">Product & distributor</label><select id="restock-product" value={selection} required disabled={saving} onChange={event => setSelection(event.target.value)}><option value="">Select a product and distributor</option>{products.map(product => { const key = `${product.dealer_shopkeeper_id}:${product.dealer_product_id}`; return <option key={key} value={key}>{product.name || product.product_name} — {product.distributor_name || product.business_name}</option>; })}</select></>}
      {["create", "approve"].includes(action?.type) && <><label htmlFor="restock-quantity">{action.type === "approve" ? `Approved quantity (maximum ${Number(action.request.requested_quantity)})` : "Requested quantity (units)"}</label><input id="restock-quantity" type="number" min="1" max={action.type === "approve" ? Math.min(Number(action.request.requested_quantity),1000000) : 1000000} step="1" required value={quantity} disabled={saving} onChange={event => setQuantity(event.target.value)} /></>}
      {action?.type === "create" && <><label htmlFor="restock-notes">Notes (optional)</label><textarea id="restock-notes" maxLength={1000} rows={3} value={notes} disabled={saving} onChange={event => setNotes(event.target.value)} /><small>{notes.length}/1,000 characters</small></>}
      {action?.type === "approve" && <p>Approving marks this quantity as incoming stock. Confirm receipt later when it reaches your warehouse.</p>}
      {action?.type === "reject" && <><label htmlFor="restock-reason">Reason for rejection</label><textarea id="restock-reason" required maxLength={500} rows={3} value={reason} disabled={saving} onChange={event => setReason(event.target.value)} /><p>The shopkeeper will see this reason.</p></>}
      {action?.type === "complete" && <p>Confirm that <strong>{Number(action.request.approved_quantity)} units</strong> have arrived at your warehouse. This moves them from incoming stock to available physical inventory. Do not confirm before receiving the stock.</p>}
      {action?.type === "cancel" && <p>Cancel this pending request? It will no longer be available for your distributor to approve. You can create a new request later.</p>}
      {actionError && <p className="commerce-error" role="alert">{actionError}</p>}<div className="dialog-actions"><button type="button" disabled={saving} onClick={close}>Go back</button><button className="commerce-primary" disabled={saving}>{saving ? "Saving…" : labels[action?.type]}</button></div>
    </form></dialog>
  </div>;
}
