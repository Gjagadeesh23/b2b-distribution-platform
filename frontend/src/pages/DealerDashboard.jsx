import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, PieChart, Pie, Cell } from "recharts";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/authState";
import api from "../services/api";
import "./DealerOverview.css";

const money = value => Number(value || 0).toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const number = value => Number(value || 0).toLocaleString("en-IN");
const shortMoney = value => `₹${new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(value)}`;
const statusInfo = {
  PLACED: ["New orders", "#f59e0b"], CONFIRMED: ["Confirmed", "#3b82f6"],
  DELIVERY_ASSIGNED: ["Assigned", "#8b5cf6"], OUT_FOR_DELIVERY: ["On the way", "#06b6d4"],
  DELIVERY_ATTEMPTED: ["Delivery attempted", "#f97316"], DELIVERED: ["Delivered", "#10b981"], CANCELLED: ["Cancelled", "#ef4444"],
};
const tools = [
  ["Products", "Prices & catalog", "/dealer-products", "▦"],
  ["Inventory", "Stock & thresholds", "/inventory", "▣"],
  ["Orders", "Review & confirm", "/dealer-orders", "↗"],
  ["Deliveries", "Assign & track", "/deliveries", "→"],
  ["Restock", "Review requests", "/distributor-restock-requests", "↻"],
];

const indiaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const presetDates = days => {
  const end = indiaToday();
  const start = new Date(end + "T00:00:00Z");
  start.setUTCDate(start.getUTCDate() - days + 1);
  return { start_date: start.toISOString().slice(0, 10), end_date: end };
};

export default function DealerDashboard() {
  const { user } = useAuth();
  const [period, setPeriod] = useState("6months");
  const [range, setRange] = useState(null);
  const [customStart, setCustomStart] = useState(indiaToday);
  const [customEnd, setCustomEnd] = useState(indiaToday);
  const [rangeError, setRangeError] = useState("");
  const requestId = useRef(0);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setLoading(true); setError("");
    try { const response = await api.get("/orders/dealer/summary", { params: range || {} }); if (currentRequest === requestId.current) setSummary(response.data); }
    catch (err) { if (currentRequest === requestId.current) setError(err.response?.data?.message || "Unable to load your dashboard. Please try again."); }
    finally { if (currentRequest === requestId.current) setLoading(false); }
  }, [range]);
  useEffect(() => { load(); }, [load]);
  const choosePeriod = event => {
    const value = event.target.value;
    setPeriod(value);
    setRangeError("");
    if (value === "6months") setRange(null);
    else if (value !== "custom") setRange(presetDates(Number(value)));
  };
  const applyCustomRange = event => {
    event.preventDefault();
    const days = (Date.parse(customEnd) - Date.parse(customStart)) / 86400000 + 1;
    if (!Number.isFinite(days) || days < 1 || days > 366) {
      setRangeError("Choose a date range between 1 and 366 days.");
      return;
    }
    setRangeError("");
    setRange({ start_date: customStart, end_date: customEnd });
  };
  const chartPeriod = range ? range.start_date + " to " + range.end_date : "Last 6 months";
  const stats = summary?.statistics || {};
  const distribution = (summary?.order_status_distribution || []).map(item => ({
    status: item.status, name: statusInfo[item.status]?.[0] || item.status.replaceAll("_", " "),
    value: Number(item.order_count), color: statusInfo[item.status]?.[1] || "#64748b",
  })).filter(item => item.value > 0);
  const statusTotal = distribution.reduce((sum,item) => sum + item.value,0);
  const pipeline = [
    ["Confirmed", stats.confirmed_orders], ["Assigned",stats.assigned_orders],
    ["On the way",stats.out_for_delivery_orders], ["Attempted",stats.attempted_orders], ["Cancelled",stats.cancelled_orders],
  ];
  const metrics = [
    ["Total orders",number(stats.total_orders),"Across your business","blue","▦"],
    ["Awaiting confirmation",number(stats.new_orders),"Orders ready for review","amber","◷"],
    ["Delivered orders",number(stats.delivered_orders),"Successfully completed","green","✓"],
    ["Total order value",money(stats.total_order_value),"Order value, not payment receipts","violet","₹"],
  ];
  return <div className="page dealer-overview">
    <header className="dealer-overview-heading"><div><p className="commerce-kicker">DISTRIBUTOR WORKSPACE</p><h1>{summary?.dealer?.business_name || user?.name || "Your business overview"}</h1><p>A clear view of your orders, stock, and deliveries.</p></div><div className="dealer-heading-actions"><button className="commerce-secondary" onClick={load} disabled={loading}>{loading ? "Refreshing…" : "↻ Refresh"}</button><Link className="commerce-primary" to="/dealer-orders">Manage orders →</Link></div></header>
    {error && <div className="commerce-error" role="alert">{error}<button className="dealer-inline-button" onClick={load} disabled={loading}>Try again</button></div>}
    <nav className="dealer-quick-tools" aria-label="Distributor shortcuts">{tools.map(([title,description,path,icon]) => <Link key={path} to={path}><span className="dealer-tool-icon" aria-hidden="true">{icon}</span><span><strong>{title}</strong><small>{description}</small></span><span className="dealer-tool-arrow" aria-hidden="true">↗</span></Link>)}</nav>
    {loading && !summary ? <div className="dealer-initial-loading" role="status">Loading your business overview…</div> : summary && <>
      <section className="dealer-metrics" aria-label="Business totals">{metrics.map(([label,value,note,color,icon]) => <article className={`dealer-metric dealer-metric-${color}`} key={label}><div><span className="dealer-metric-label">{label}</span><span className="dealer-metric-icon" aria-hidden="true">{icon}</span></div><strong>{value}</strong><small>{note}</small></article>)}</section>
      <div className="dealer-pipeline" aria-label="Other order statuses"><span>Order pipeline</span>{pipeline.map(([label,count]) => <span key={label}>{label} <strong>{number(count)}</strong></span>)}</div>
      {Number(stats.new_orders) > 0 && <div className="dealer-attention"><span><strong>{number(stats.new_orders)} orders need your attention</strong><small>Review new orders and confirm them before arranging delivery.</small></span><Link className="commerce-secondary dealer-review-button" to="/dealer-orders?status=PLACED">Review orders →</Link></div>}
      <div className="dealer-chart-controls">
        <label htmlFor="dealer-chart-period">Chart period</label>
        <select id="dealer-chart-period" value={period} onChange={choosePeriod}>
          <option value="1">1 day (today)</option><option value="7">1 week</option><option value="30">1 month (30 days)</option><option value="90">3 months (90 days)</option><option value="6months">6 months</option><option value="custom">Custom dates</option>
        </select>
        {period === "custom" && <form onSubmit={applyCustomRange}>
          <label>From<input type="date" value={customStart} onChange={event => setCustomStart(event.target.value)} required/></label>
          <label>To<input type="date" value={customEnd} min={customStart} onChange={event => setCustomEnd(event.target.value)} required/></label>
          <button className="commerce-primary" type="submit">Apply dates</button>
        </form>}
        <span role="status">{loading ? "Updating charts..." : chartPeriod + " | India time"}</span>
        {rangeError && <p className="commerce-error" role="alert">{rangeError}</p>}
      </div>
      <div className="dealer-chart-grid" aria-busy={loading}>
        <section className="dealer-panel"><div className="dealer-panel-heading"><div><h2>Order value over time</h2><p>Order value and order count over time</p></div><span className="dealer-panel-tag">{range ? (range.start_date === range.end_date ? "Hourly" : "Daily") : "Monthly"}</span></div>
          {(summary.monthly_sales || []).length ? <div className="dealer-sales-chart" onMouseDown={event => event.preventDefault()}><ResponsiveContainer width="100%" height="100%"><ComposedChart data={summary.monthly_sales} margin={{top:12,right:4,left:0,bottom:4}}><defs><linearGradient id="dealer-sales-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6366f1"/><stop offset="100%" stopColor="#a5b4fc"/></linearGradient></defs><CartesianGrid stroke="#e8ecf6" strokeDasharray="3 4" vertical={false}/><XAxis dataKey="month" tick={{fontSize:10,fill:"#64748b"}} tickLine={false} axisLine={false} minTickGap={16}/><YAxis yAxisId="value" tickFormatter={shortMoney} tick={{fontSize:10,fill:"#64748b"}} tickLine={false} axisLine={false} width={60}/><YAxis yAxisId="orders" orientation="right" allowDecimals={false} tick={{fontSize:10,fill:"#64748b"}} tickLine={false} axisLine={false} width={30}/><Tooltip formatter={(value,name) => name === "Order value" ? [money(value),name] : [number(value),name]} contentStyle={{borderRadius:10,border:"1px solid #dfe5f3",fontSize:12}}/><Legend iconType="circle" wrapperStyle={{fontSize:11,paddingTop:12}}/><Bar yAxisId="value" dataKey="revenue" name="Order value" fill="url(#dealer-sales-fill)" radius={[5,5,0,0]} maxBarSize={48}/><Line yAxisId="orders" type="monotone" dataKey="order_count" name="Orders" stroke="#f59e0b" strokeWidth={2.5} dot={{r:3,fill:"#fff",strokeWidth:2}}/></ComposedChart></ResponsiveContainer></div> : <p className="dealer-empty">No order value to display for this period.</p>}
        </section>
        <section className="dealer-panel"><div className="dealer-panel-heading"><div><h2>Order breakdown</h2><p>Orders placed in the selected period by current status</p></div></div>{statusTotal ? <><div className="dealer-donut-chart" onMouseDown={event => event.preventDefault()}><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={distribution} dataKey="value" nameKey="name" innerRadius={58} outerRadius={82} paddingAngle={3} stroke="none">{distribution.map(item => <Cell key={item.status} fill={item.color}/>)}</Pie><Tooltip formatter={value => [number(value),"Orders"]} contentStyle={{borderRadius:10,border:"1px solid #dfe5f3",fontSize:12}}/></PieChart></ResponsiveContainer><div className="dealer-donut-total" aria-hidden="true"><strong>{number(statusTotal)}</strong><span>Total orders</span></div></div><ul className="dealer-status-key">{distribution.map(item => <li key={item.status}><span><i style={{background:item.color}}/>{item.name}</span><strong>{number(item.value)}</strong></li>)}</ul></> : <p className="dealer-empty">No orders in this period.</p>}</section>
      </div>
      <section className="dealer-panel"><div className="dealer-panel-heading"><div><h2>Recent orders</h2><p>Your five latest orders, with quick access to details</p></div><Link className="commerce-secondary dealer-view-all" to="/dealer-orders">View all orders →</Link></div>{!(summary.recent_orders || []).length ? <p className="dealer-empty">New orders from your shops will appear here.</p> : <div className="dealer-table-scroll"><table><thead><tr><th>Order</th><th>Shop</th><th>Status</th><th>Order value</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{summary.recent_orders.map(order => <tr key={order.id}><td><strong>{order.order_number}</strong><small>{order.created_at ? new Date(order.created_at).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"}) : ""}</small></td><td>{order.shop_name || "—"}</td><td><span className={`dealer-order-badge dealer-order-${order.status?.toLowerCase()}`}>{statusInfo[order.status]?.[0] || order.status?.replaceAll("_"," ")}</span></td><td className="dealer-table-money">{money(order.total_amount)}</td><td><Link className="commerce-primary dealer-table-link" to={`/orders/${order.id}`} aria-label={`View order ${order.order_number}`}>View details →</Link></td></tr>)}</tbody></table></div>}</section>
    </>}
  </div>;
}
