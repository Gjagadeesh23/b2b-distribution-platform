import { useCallback, useEffect, useRef, useState } from "react";
import api from "../services/api";

export default function AdminDashboard() {
  const [dealers, setDealers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selection, setSelection] = useState(null);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const dialog = useRef(null);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const response = await api.get("/admin/pending-dealers"); setDealers(response.data.dealers || []); }
    catch (err) { setError(err.response?.data?.message || "Unable to load dealer applications."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (selection) dialog.current?.showModal(); }, [selection]);
  const update = async event => {
    event.preventDefault(); if (saving) return; setSaving(true); setActionError("");
    try {
      const response = await api.patch(`/admin/dealers/${selection.dealer.dealer_id}/verification`, { verification_status: selection.status });
      dialog.current.close(); setSelection(null); setNotice(response.data.message); await load();
    } catch (err) { setActionError(err.response?.data?.message || "Unable to update this application."); }
    finally { setSaving(false); }
  };
  return <div className="page admin-dashboard">
    <header className="commerce-heading"><div><p className="commerce-kicker">ADMINISTRATION</p><h1>Dealer applications</h1><p>Review business details before approving distributor access.</p></div><button className="commerce-secondary" onClick={load} disabled={loading || saving}>{loading ? "Loading…" : "Refresh"}</button></header>
    <div className="commerce-stats"><div><small>Awaiting review</small><strong>{dealers.length}</strong></div></div>
    {notice && <p className="success-message" role="status">{notice}</p>}{error && <div className="commerce-error" role="alert">{error}<button onClick={load}>Retry</button></div>}
    <section className="commerce-panel"><h2>Pending applications</h2>{loading ? <p role="status">Loading applications…</p> : !error && !dealers.length ? <p>All caught up. There are no applications awaiting review.</p> : !error && <div className="table-scroll"><table><thead><tr><th>Business</th><th>Contact</th><th>Location</th><th>GST number</th><th>Review</th></tr></thead><tbody>{dealers.map(dealer => <tr key={dealer.dealer_id}><td><strong>{dealer.business_name}</strong><small className="table-subline">Applied {new Date(dealer.created_at).toLocaleDateString("en-IN")}</small></td><td>{dealer.business_phone || dealer.phone}<small className="table-subline">{dealer.email || "No email provided"}</small></td><td>{[dealer.address_line1,dealer.city,dealer.state,dealer.pincode].filter(Boolean).join(", ")}</td><td>{dealer.gst_number || "Not provided"}</td><td><div className="table-actions"><button className="commerce-secondary" onClick={() => { setActionError(""); setSelection({dealer,status:"REJECTED"}); }}>Reject</button><button className="commerce-primary" onClick={() => { setActionError(""); setSelection({dealer,status:"VERIFIED"}); }}>Approve</button></div></td></tr>)}</tbody></table></div>}</section>
    <dialog className="commerce-dialog" ref={dialog} aria-labelledby="dealer-review-title" onCancel={event => { if (saving) event.preventDefault(); else setSelection(null); }} onClose={() => setSelection(null)}><form onSubmit={update}><p className="commerce-kicker">APPLICATION REVIEW</p><h2 id="dealer-review-title">{selection?.status === "VERIFIED" ? "Approve distributor?" : "Reject application?"}</h2><p><strong>{selection?.dealer.business_name}</strong></p><p>{selection?.status === "VERIFIED" ? "Confirm that you have reviewed this business. Approval enables the distributor to access verified dealer features." : "This application will leave the pending list and be marked rejected."}</p>{actionError && <p className="commerce-error" role="alert">{actionError}</p>}<div className="dialog-actions"><button type="button" disabled={saving} onClick={() => dialog.current.close()}>Go back</button><button className="commerce-primary" disabled={saving}>{saving ? "Saving…" : "Confirm decision"}</button></div></form></dialog>
  </div>;
}
