import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api";
import PayLaterOrders from "../components/PayLaterOrders";
import "./Bills.css";

const money = value => Number(value || 0).toLocaleString("en-IN", { style: "currency", currency: "INR" });
const sumDue = rows => rows.reduce((sum, row) => sum + Math.round(Number(row.amount_due) * 100), 0) / 100;
const date = value => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export default function Bills() {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [supplier, setSupplier] = useState("");
  const [status, setStatus] = useState("due");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/payments/bills");
      setReport(data);
    } catch (error) {
      setError(error.response?.data?.message || "Unable to load bills and dues.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const bills = report?.bills || [];
  const accounts = report?.credit_accounts || [];
  const suppliers = new Map();
  for (const row of [...bills, ...accounts]) {
    if (!suppliers.has(row.dealer_id)) suppliers.set(row.dealer_id, {
      id: row.dealer_id, name: row.distributor_name, phone: row.distributor_phone,
      bills: [], accounts: [],
    });
  }
  for (const bill of bills) suppliers.get(bill.dealer_id).bills.push(bill);
  for (const account of accounts) suppliers.get(account.dealer_id).accounts.push(account);
  const supplierList = [...suppliers.values()].map(item => ({
    ...item, upiDue: sumDue(item.bills), creditDue: sumDue(item.accounts),
    totalDue: sumDue([...item.bills, ...item.accounts]),
  })).sort((a, b) => b.totalDue - a.totalDue || a.name.localeCompare(b.name));
  const matches = row => status === "all" || (status === "due" ? Number(row.amount_due) > 0 : Number(row.amount_due) === 0 && row.bill_state !== "AWAITING_RECEIPT");
  const visible = supplierList.filter(item => (!supplier || supplier === item.id)
    && (item.bills.some(matches) || item.accounts.some(matches)));
  const upiDue = sumDue(bills);
  const creditDue = sumDue(accounts);

  return <div className="page bills-page">
    <header className="bills-heading"><div><h1>Bills &amp; dues</h1><p>Track what you owe each distributor and review your bills.</p></div><button className="commerce-secondary" onClick={load} disabled={loading}>{loading ? "Refreshing…" : "Refresh balances"}</button></header>
    {error && <p className="commerce-error" role="alert">{error}</p>}
    {loading ? <p role="status">Loading your bills…</p> : !error && report && <>
      <section className="bills-totals" aria-label="Outstanding amounts">
        <article><span>Total to pay</span><strong>{money(upiDue + creditDue)}</strong></article>
        <article><span>Unpaid UPI bills</span><strong>{money(upiDue)}</strong></article>
        <article><span>Credit balance to pay</span><strong>{money(creditDue)}</strong></article>
        <article><span>Distributors you owe</span><strong>{supplierList.filter(item => item.totalDue > 0).length}</strong></article>
      </section>
      <p className="bills-note">Credit balances include recorded credit purchases and payments. Credit repayments are tracked against the distributor account. UPI bills become outstanding after receipt confirmation. Upcoming orders appear under All bills & accounts.</p>
      <div className="bills-filters">
        <label>Distributor<select value={supplier} onChange={event => setSupplier(event.target.value)}><option value="">All distributors</option>{supplierList.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Show<select value={status} onChange={event => setStatus(event.target.value)}><option value="due">Amounts to pay</option><option value="paid">Paid bills &amp; cleared accounts</option><option value="all">All bills &amp; accounts</option></select></label>
        <span role="status">{visible.length} distributors</span>
      </div>
      {!visible.length && <div className="commerce-panel bills-empty"><h2>{status === "due" ? "No outstanding bills" : "No matching bills"}</h2><p>{status === "due" ? "Your recorded balances are clear for this selection." : "Choose another distributor or change the filter."}</p><Link to="/orders">View your orders</Link></div>}
      <PayLaterOrders rows={report.credit_orders || []} dealerId={supplier || undefined}/>
      <div className="bills-suppliers">{visible.map(item => <section className="commerce-panel bills-supplier" key={item.id}>
        <header><div><h2>{item.name}</h2>{item.phone && <a href={`tel:${item.phone}`}>{item.phone}</a>}</div><div className="bills-amount"><small>Total to pay</small><strong>{money(item.totalDue)}</strong></div></header>
        {item.accounts.filter(matches).map(account => <div className="bills-credit" key={account.credit_account_id}>
          <div><strong>Credit account</strong><small>Terms · {account.payment_terms.replaceAll("_", " ").toLowerCase()}{account.account_status !== "ACTIVE" ? ` · ${account.account_status.toLowerCase()}` : ""}</small></div>
          <strong>{money(account.amount_due)}</strong><Link className="commerce-secondary" to={`/payments?account=${account.credit_account_id}`}>View ledger &amp; payments</Link>
        </div>)}
        {item.bills.filter(matches).length > 0 && <div className="bills-table-scroll"><table><caption>UPI bills</caption><thead><tr><th>Bill / order</th><th>Order date</th><th>Bill amount</th><th>To pay</th><th>Payment</th><th>Action</th></tr></thead><tbody>
          {item.bills.filter(matches).map(bill => <tr key={bill.id}><td><strong>{bill.order_number}</strong><small>{bill.status.replaceAll("_", " ").toLowerCase()}</small></td><td>{date(bill.created_at)}</td><td>{money(bill.total_amount)}</td><td>{money(bill.amount_due)}</td><td><span className={Number(bill.amount_due) > 0 ? "bills-pending" : "bills-paid"}>{bill.bill_state === "AWAITING_RECEIPT" ? "Awaiting receipt" : Number(bill.amount_due) > 0 ? "Unpaid" : "Paid"}</span></td><td><Link to={`/orders/${bill.id}`}>View bill &amp; order</Link>{Number(bill.amount_due) > 0 && <Link to="/orders">Review payment</Link>}</td></tr>)}
        </tbody></table></div>}
      </section>)}</div>
    </>}
  </div>;
}
