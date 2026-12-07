import { useEffect, useState, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import api from "../services/api";
import "./DealerOrders.css";

function DealerOrders() {
  const navigate = useNavigate();
  const requestVersion = useRef(0);
  const [queryParams] = useSearchParams();
  const requestedStatus = queryParams.get("status") || "ALL";

  const [orders, setOrders] = useState([]);
  const [paymentFilter, setPaymentFilter] = useState("");
  const [creditDecision, setCreditDecision] = useState("");

  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total_orders: 0,
    total_pages: 0,
  });

  const [statusFilter, setStatusFilter] = useState(requestedStatus);
  useEffect(() => {
    const valid = ["ALL", "PLACED", "CONFIRMED", "DELIVERY_ASSIGNED", "OUT_FOR_DELIVERY", "DELIVERY_ATTEMPTED", "DELIVERED", "CANCELLED"];
    setStatusFilter(valid.includes(requestedStatus) ? requestedStatus : "ALL");
    setPagination(previous => ({ ...previous, page: 1 }));
  }, [requestedStatus]);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // FETCH DEALER ORDERS
  const fetchOrders = useCallback(async () => {
    const version = ++requestVersion.current;
    try {
      setLoading(true);
      setError("");

      const params = {
        page: pagination.page,
        limit: pagination.limit,
        search,
        startDate,
        endDate,
        paymentMethod: paymentFilter,
        creditDecision,
      };

      // Only send status when a specific status is selected.
      if (statusFilter !== "ALL") {
        params.status = statusFilter;
      }

      const response = await api.get("/orders/dealer", { params });

      if (version !== requestVersion.current) return;
      setOrders(response.data.orders || []);

      setPagination((previous) => ({
        ...previous,
        ...response.data.pagination,
      }));
    } catch (err) {
      if (version !== requestVersion.current) return;

      setError(
        err.response?.data?.message ||
          "Unable to load dealer orders."
      );
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [
    pagination.page,
    pagination.limit,
    statusFilter,
    search,
    startDate,
    endDate,
    paymentFilter,
    creditDecision,
  ]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  // RESET PAGE WHEN FILTERS CHANGE
  const resetPage = () => {
    setPagination((previous) => ({
      ...previous,
      page: 1,
    }));
  };

  // SEARCH
  const handleSearch = (event) => {
    event.preventDefault();

    resetPage();
    setSearch(searchInput.trim());
  };

  // CLEAR FILTERS
  const clearFilters = () => {
    setSearchInput("");
    setSearch("");
    setStatusFilter("ALL");
    setPaymentFilter("");
    setCreditDecision("");
    setStartDate("");
    setEndDate("");

    setPagination((previous) => ({
      ...previous,
      page: 1,
    }));
  };

  // AMOUNT FORMATTER
  const formatAmount = amount => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(amount || 0));

  // DATE FORMATTER
  const formatDate = (date) => {
    if (!date) return "N/A";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return "N/A";
    }

    return parsedDate.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };


  const statuses = { ALL: "All orders", PLACED: "Awaiting confirmation", CONFIRMED: "Confirmed", DELIVERY_ASSIGNED: "Delivery assigned", OUT_FOR_DELIVERY: "Out for delivery", DELIVERY_ATTEMPTED: "Delivery attempted", DELIVERED: "Delivered", CANCELLED: "Cancelled" };
  const changeStatus = value => {
    resetPage();
    setPaymentFilter("");
    setCreditDecision("");
    setStatusFilter(value);
  };
  const showPayLater = () => {
    resetPage();
    setStatusFilter("ALL");
    setPaymentFilter("CREDIT");
    setCreditDecision("REQUESTED");
  };
  return <main className="commerce-container dealer-orders-workspace">
    <header className="do-heading"><div><p className="commerce-kicker">DISTRIBUTOR ORDER DESK</p><h1>Orders</h1><p>Review shopkeeper orders and follow payment and delivery progress.</p></div><div><button onClick={fetchOrders} disabled={loading}>{loading ? "Refreshing..." : "Refresh"}</button><button onClick={() => navigate("/dealer-dashboard")}>Back to overview</button></div></header>
    <nav className="do-tabs" aria-label="Quick order filters">{["ALL","PLACED","CONFIRMED","OUT_FOR_DELIVERY","DELIVERED"].map(value => <button key={value} aria-pressed={!paymentFilter && statusFilter === value} onClick={() => changeStatus(value)}>{statuses[value]}</button>)}<button aria-pressed={paymentFilter === "CREDIT"} onClick={showPayLater}>Pay later</button></nav>
    {paymentFilter === "CREDIT" && <div className="do-credit-filter">
      <div><h2>Pay later orders</h2><p>Review credit requests and track the dealer approval decision.</p></div>
      <label>Approval status<select value={creditDecision} onChange={event => { resetPage(); setCreditDecision(event.target.value); }}>
        <option value="REQUESTED">Awaiting approval</option><option value="APPROVED">Approved</option><option value="DECLINED">Declined</option><option value="">All Pay later orders</option>
      </select></label>
    </div>}
    <section className="do-panel" aria-label="Order search and results" aria-busy={loading}>
      <form className="do-search" onSubmit={handleSearch}><label>Find an order<input type="search" placeholder="Order number or shop name" value={searchInput} onChange={event => setSearchInput(event.target.value)} /></label><button className="do-primary" type="submit">Search</button></form>
      <div className="do-filters"><label>Order status<select value={statusFilter} onChange={event => { resetPage(); setStatusFilter(event.target.value); }}>{Object.entries(statuses).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>From date<input type="date" value={startDate} max={endDate || undefined} onChange={event => { resetPage(); setStartDate(event.target.value); }} /></label><label>To date<input type="date" value={endDate} min={startDate || undefined} onChange={event => { resetPage(); setEndDate(event.target.value); }} /></label><button onClick={clearFilters}>Clear filters</button></div>
      <div className="do-results" aria-live="polite"><strong>{loading ? "Loading orders..." : pagination.total_orders + " matching orders"}</strong><span>{paymentFilter === "CREDIT" ? "Pay later / " + ({ REQUESTED: "Awaiting approval", APPROVED: "Approved", DECLINED: "Declined" }[creditDecision] || "All decisions") : statuses[statusFilter]}{search ? " / Search: " + search : ""}</span></div>
      {error ? <div className="do-message" role="alert"><h2>Unable to load orders</h2><p>{error}</p><button onClick={fetchOrders}>Try again</button></div> : loading ? <p className="do-message" role="status">Getting the latest orders...</p> : orders.length === 0 ? <div className="do-message"><h2>No matching orders</h2><p>Try another search or date range.</p><button onClick={clearFilters}>Clear filters</button></div> : <div className="do-list">{orders.map(order => <article className="do-order" key={order.id}>
        <div className="do-order-top"><div><h2>{order.order_number}</h2><small>{formatDate(order.placed_at || order.created_at)}</small></div><span className={"do-status do-status-" + order.status}>{statuses[order.status] || order.status?.replaceAll("_", " ") || "Unknown"}</span></div>
        <dl className="do-details"><div><dt>Shopkeeper</dt><dd>{order.shop_name || "Shopkeeper"}</dd></div><div><dt>Order value</dt><dd className="do-value">{formatAmount(order.total_amount)}</dd></div><div><dt>Payment</dt><dd>{order.payment_method === "CREDIT" ? "Pay later" : order.payment_method || "Not specified"}<span className={"do-payment " + (["PAID","COMPLETED"].includes(order.payment_status) ? "paid" : "pending")}>{order.payment_method === "CREDIT" ? (order.payment_status === "CREDIT_DECLINED" ? "Declined" : order.status === "PLACED" ? "Approval requested" : "Credit purchase") : order.payment_status?.replaceAll("_", " ") || "Not recorded"}</span></dd></div><div><dt>Delivery</dt><dd>{(order.delivery_status || "Not assigned").replaceAll("_", " ")}</dd></div></dl>
        <footer><span>{order.status === "PLACED" ? "Review this order before arranging delivery." : order.status === "CONFIRMED" ? "Ready to arrange delivery." : "Open details for items and order history."}</span><button className={order.status === "PLACED" ? "do-primary" : ""} aria-label={"Open order " + order.order_number} onClick={() => navigate("/orders/" + order.id)}>{order.status === "PLACED" ? "Review order" : "View details"} &rarr;</button></footer>
      </article>)}</div>}
      {!loading && !error && pagination.total_pages > 0 && <nav className="do-pagination" aria-label="Order pages"><span>Page {pagination.page} of {pagination.total_pages}</span><div><button disabled={pagination.page <= 1} onClick={() => setPagination(previous => ({...previous,page:previous.page-1}))}>Previous</button><button className="do-primary" disabled={pagination.page >= pagination.total_pages} onClick={() => setPagination(previous => ({...previous,page:previous.page+1}))}>Next &rarr;</button></div></nav>}
    </section>
  </main>;
}
export default DealerOrders;
