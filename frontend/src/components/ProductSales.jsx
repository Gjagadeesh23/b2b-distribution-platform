import { useCallback, useEffect, useRef, useState } from "react";
import { BarChart, Bar, Cell, CartesianGrid, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import api from "../services/api";
import "./ProductSales.css";

const colors = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#64748b"];
const money = value => Number(value).toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
function datesFor(days) {
  const end = today();
  const start = new Date(end + "T00:00:00Z");
  start.setUTCDate(start.getUTCDate() - days + 1);
  return { start_date: start.toISOString().slice(0, 10), end_date: end };
}
function productLabel(product) {
  return [product.product_name, product.brand, product.pack_size ? `${Number(product.pack_size)} ${product.unit}` : product.unit].filter(Boolean).join(" · ");
}

export default function ProductSales({ product }) {
  const productId = product.dealer_product_id ?? product.id;
  const [period, setPeriod] = useState("30");
  const [range, setRange] = useState(() => datesFor(30));
  const [start, setStart] = useState(range.start_date);
  const [end, setEnd] = useState(range.end_date);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dateError, setDateError] = useState("");
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(10);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/orders/dealer/product-sales", { params: { ...range, product_id: productId } });
      if (id === requestId.current) setReport(data);
    } catch (error) {
      if (id === requestId.current) setError(error.response?.data?.message || "Unable to load product sales.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [range, productId]);
  useEffect(() => {
    load();
    return () => { requestId.current += 1; };
  }, [load]);

  function choosePeriod(event) {
    const value = event.target.value;
    setPeriod(value);
    setDateError("");
    setVisibleCount(10);
    if (value !== "custom") setRange(datesFor(Number(value)));
  }
  function applyDates(event) {
    event.preventDefault();
    const days = (Date.parse(end) - Date.parse(start)) / 86400000 + 1;
    if (!Number.isFinite(days) || days < 1 || days > 366) {
      setDateError("Choose a date range between 1 and 366 days.");
      return;
    }
    setDateError("");
    setVisibleCount(10);
    setRange({ start_date: start, end_date: end });
  }

  const products = report?.products || [];
  const total = products.reduce((sum, product) => sum + product.sales_value, 0);
  const shops = report?.shop_sales || [];
  const leading = shops.slice(0, 6).map((shop, index) => ({ ...shop, color: colors[index] }));
  const remaining = shops.slice(6).reduce((sum, shop) => sum + shop.value, 0);
  const pieData = remaining > 0 ? [...leading, { name: "Other shops", value: remaining, color: colors[6] }] : leading;
  const barData = report?.daily_sales || [];
  const filtered = products.filter(product => productLabel(product).toLowerCase().includes(search.trim().toLowerCase()));

  return <section className="dealer-panel product-sales" aria-labelledby="product-sales-title">
    <div className="dealer-panel-heading">
      <div><h2 id="product-sales-title">{product.name || product.product_name} sales</h2><p>Delivered products by completion date. Older orders without completion dates use their order date. Values include item tax and discounts.</p></div>
      <button className="commerce-secondary" onClick={load} disabled={loading}>Refresh sales</button>
    </div>
    <div className="dealer-chart-controls">
      <label htmlFor="product-sales-period">Sales period</label>
      <select id="product-sales-period" value={period} onChange={choosePeriod}>
        <option value="1">1 day (today)</option><option value="7">1 week</option><option value="30">1 month (30 days)</option><option value="90">3 months (90 days)</option><option value="180">6 months (180 days)</option><option value="custom">Custom dates</option>
      </select>
      {period === "custom" && <form onSubmit={applyDates}>
        <label>From<input type="date" value={start} onChange={event => setStart(event.target.value)} required/></label>
        <label>To<input type="date" value={end} min={start} onChange={event => setEnd(event.target.value)} required/></label>
        <button className="commerce-primary" type="submit">Apply dates</button>
      </form>}
      {dateError && <p className="commerce-error" role="alert">{dateError}</p>}
    </div>
    {error && <p className="commerce-error" role="alert">{error}</p>}
    {loading ? <p role="status">Loading product sales…</p> : !error && report && <>
      <p className="product-sales-period">{report.start_date} to {report.end_date} · India time</p>
      <div className="product-sales-totals"><div><span>Product sales value</span><strong>{money(total)}</strong></div><div><span>Quantity sold ({product.unit})</span><strong>{products.reduce((sum, row) => sum + row.quantity, 0).toLocaleString("en-IN")}</strong></div></div>
      {!products.length ? <p className="dealer-empty">No delivered products in this period. Choose another date range to explore sales.</p> : <>
        <div className="product-sales-charts">
          <div><h3>Sales over time</h3><div className="product-sales-bars" style={{ height: 300 }}>
            <ResponsiveContainer width="100%" height="100%"><BarChart data={barData} margin={{ left: 5, right: 20, top: 10, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 4" vertical={false}/><XAxis dataKey="name" tick={{ fontSize: 10 }} minTickGap={28}/>
              <YAxis width={65} tick={{ fontSize: 11 }} tickFormatter={value => new Intl.NumberFormat("en-IN", { notation: "compact" }).format(value)}/>
              <Tooltip formatter={value => [money(value), "Sales value"]}/><Bar dataKey="value" fill="#6366f1" radius={[4, 4, 0, 0]} maxBarSize={24}/>
            </BarChart></ResponsiveContainer>
          </div></div>
          <div><h3>Sales value by shop</h3>{total > 0 ? <>
            <div className="product-sales-pie"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={pieData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={84} paddingAngle={2}>{pieData.map((item, index) => <Cell key={index} fill={item.color}/>)}</Pie><Tooltip formatter={value => [money(value), "Sales value"]}/></PieChart></ResponsiveContainer></div>
            <ul className="product-sales-key">{pieData.map((item, index) => <li key={index}><span><i style={{ background: item.color }}/>{item.name}</span><strong>{(item.value / total * 100).toFixed(1)}%</strong></li>)}</ul>
          </> : <p className="dealer-empty">Delivered products have zero recorded sales value.</p>}</div>
        </div>
        <div className="product-sales-table-heading"><h3>Product breakdown</h3><label><span className="sr-only">Search sold products</span><input type="search" placeholder="Search product or brand" value={search} onChange={event => { setSearch(event.target.value); setVisibleCount(10); }}/></label></div>
        <div className="dealer-table-scroll"><table><thead><tr><th>Product</th><th>Quantity sold</th><th>Orders</th><th>Sales value</th><th>Share</th></tr></thead><tbody>
          {filtered.slice(0, visibleCount).map((product, index) => <tr key={index}><td><strong>{product.product_name}</strong><small>{[product.brand, product.pack_size ? `${Number(product.pack_size)} ${product.unit}` : product.unit].filter(Boolean).join(" · ")}</small></td><td>{product.quantity.toLocaleString("en-IN")} {product.unit}</td><td>{product.order_count}</td><td>{money(product.sales_value)}</td><td>{total ? (product.sales_value / total * 100).toFixed(1) : "0.0"}%</td></tr>)}
        </tbody></table></div>
        {!filtered.length && <p className="dealer-empty">No matching products.</p>}
        {visibleCount < filtered.length && <button className="commerce-secondary" onClick={() => setVisibleCount(count => count + 10)}>Show more products</button>}
      </>}
    </>}
  </section>;
}
