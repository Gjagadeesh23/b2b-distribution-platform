
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import OrderProgress from "../components/OrderProgress";
import { useNavigate, useSearchParams } from "react-router-dom";
import api from "../services/api";
import useDemoPayments from "../services/useDemoPayments";
import { useAuth } from "../context/authState";

function Orders() {
  const demoPayments = useDemoPayments();
  const navigate = useNavigate();
  const [urlParams] = useSearchParams();
  const requestedStatus = urlParams.get("status") || "";
  const { user, loading: authLoading } = useAuth();

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(requestedStatus);
  useEffect(() => { setStatusFilter(requestedStatus); }, [requestedStatus]);
  const [accountSummary, setAccountSummary] = useState(null);
  const [paymentOrder, setPaymentOrder] = useState(null);
  const [transactionReference, setTransactionReference] = useState("");
  const paymentDialog = useRef(null);
  useEffect(() => { if (paymentOrder) paymentDialog.current?.showModal(); }, [paymentOrder]);
  const [orders, setOrders] = useState([]);
  const [payments, setPayments] = useState([]);

  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(true);

  const [error, setError] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const [page, setPage] = useState(1);
  const [payingOrderId, setPayingOrderId] = useState(null);

  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total_orders: 0,
    total_pages: 1,
  });

  const shopId = user?.shop_id || user?.shopId;

  // ==================================================
  // FETCH ORDERS
  // ==================================================

  const fetchOrders = useCallback(async (requestedPage = 1, options = {}) => {
    const { showLoader = true } = options;
    try {
      if (showLoader) setLoading(true);
      setError("");

      if (!shopId) {
        throw new Error(
          "No shop is associated with your account. Please contact support."
        );
      }

      const response = await api.get(
        `/orders/shop/${shopId}`,
        {
          params: {
            page: requestedPage,
            limit: 10,
            search,
            status: statusFilter,
          },
        }
      );

      const receivedOrders = Array.isArray(response.data?.orders)
        ? response.data.orders
        : Array.isArray(response.data?.data)
          ? response.data.data
          : [];

      setOrders(receivedOrders);
      setAccountSummary(response.data.summary || null);

      setPagination(
        response.data?.pagination || {
          page: requestedPage,
          limit: 10,
          total_orders: receivedOrders.length,
          total_pages: 1,
        }
      );

      setPage(requestedPage);
    } catch (err) {
      console.error("Failed to fetch orders:", err);

      // Retain previously loaded orders if a refresh fails.
      setError(
        err.response?.data?.message ||
        err.message ||
        "Unable to load your orders."
      );
    } finally {
      if (showLoader) setLoading(false);
    }
  }, [shopId, search, statusFilter]);

  // ==================================================
  // FETCH PAYMENT HISTORY
  // ==================================================

  const fetchPaymentHistory = useCallback(async () => {
    try {
      setHistoryLoading(true);
      setHistoryError("");

      const response = await api.get("/payments/orders/history");

      const receivedPayments = Array.isArray(response.data?.payments)
        ? response.data.payments
        : [];

      setPayments(receivedPayments);
    } catch (err) {
      console.error("Failed to fetch payment history:", err);

      // History failures must not appear as order-payment failures.
      setHistoryError(
        err.response?.data?.message ||
        "Unable to load payment history."
      );
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  // ==================================================
  // INITIAL DATA LOAD
  // ==================================================

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      setError("Please sign in to view your orders.");
      setLoading(false);
      setHistoryLoading(false);
      return;
    }

    fetchOrders(1);
    fetchPaymentHistory();

  }, [authLoading, user, fetchOrders, fetchPaymentHistory]);

  // Refresh both sections without hiding existing orders.
  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.all([
        fetchOrders(page, { showLoader: false }),
        fetchPaymentHistory(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  // ==================================================
  // PAYMENT SUMMARY
  // ==================================================

  const paymentSummary = useMemo(() => {
    const pendingUPIOrders = orders.filter((order) => {
      const method = (
        order.payment_method || order.paymentMethod || ""
      ).toUpperCase();

      const status = (
        order.payment_status || order.paymentStatus || ""
      ).toUpperCase();

      const orderStatus = (order.status || "").toUpperCase();

      return (
        method === "UPI" &&
        status !== "PAID" &&
        orderStatus !== "CANCELLED"
      );
    });

    const paidOrders = orders.filter((order) => {
      const status = (
        order.payment_status || order.paymentStatus || ""
      ).toUpperCase();

      return status === "PAID";
    });

    const outstandingAmount = pendingUPIOrders.reduce(
      (total, order) => {
        return total + Number(
          order.total_amount ??
          order.totalAmount ??
          order.total ??
          0
        );
      },
      0
    );

    return {
      pendingCount: pendingUPIOrders.length,
      paidCount: paidOrders.length,
      outstandingAmount,
    };
  }, [orders]);

  // ==================================================
  // FORMAT HELPERS
  // ==================================================

  const getStatusClass = (status) => {
    switch ((status || "").toUpperCase()) {
      case "DELIVERED":
        return "status-delivered";

      case "CANCELLED":
        return "status-cancelled";

      case "PLACED":
        return "status-placed";

      case "CONFIRMED":
        return "status-confirmed";

      case "OUT_FOR_DELIVERY":
        return "status-delivery";

      default:
        return "status-default";
    }
  };

  const formatDate = (date) => {
    if (!date) return "N/A";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "N/A";

    return parsedDate.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const formatAmount = (amount) => {
    const parsedAmount = Number(amount);

    return Number.isFinite(parsedAmount)
      ? parsedAmount.toFixed(2)
      : "0.00";
  };

  const totalOrders = Number(
    pagination.total_orders ?? orders.length
  );

  // ==================================================
  // PAY NOW
  // ==================================================

  const handlePayNow = async (order) => {
    if (payingOrderId !== null) return;

    const orderId = order.id || order.order_id || order.orderId;

    const amount = Number(
      order.total_amount ??
      order.totalAmount ??
      order.total ??
      0
    );

    if (!orderId || !Number.isFinite(amount) || amount <= 0) {
      setPaymentError("Invalid order ID or payment amount.");
      return;
    }

    const paymentMethod = (
      order.payment_method || order.paymentMethod || ""
    ).toUpperCase();

    const paymentStatus = (
      order.payment_status || order.paymentStatus || ""
    ).toUpperCase();

    const orderStatus = (order.status || "").toUpperCase();

    if (paymentMethod !== "UPI") {
      setPaymentError("Pay Now is currently available only for UPI orders.");
      return;
    }

    if (paymentStatus === "PAID") {
      setPaymentError("This order has already been paid.");
      return;
    }

    if (orderStatus === "CANCELLED") {
      setPaymentError("Payment is not available for cancelled orders.");
      return;
    }

    try {
      setPayingOrderId(orderId);
      setPaymentError("");
      setSuccessMessage("");

      const response = await api.post(
        `/payments/orders/${orderId}`,
        {
          payment_method: "UPI",
          payment_amount: amount,
          transaction_reference:
            transactionReference.trim() || null,
        }
      );

      paymentDialog.current?.close();
      setPaymentOrder(null);
      setSuccessMessage(
        response.data?.message ||
        "Test payment recorded successfully."
      );

      await Promise.all([
        fetchOrders(page, { showLoader: false }),
        fetchPaymentHistory(),
      ]);

    } catch (err) {
      console.error("Payment failed:", err);

      setPaymentError(
        err.response?.data?.message ||
        "Unable to record payment. Please try again."
      );

    } finally {
      setPayingOrderId(null);
    }
  };

  // ==================================================
  // LOADING
  // ==================================================

  if (authLoading || loading) {
    return (
      <div className="page orders-page">
        <div className="page-header">
          <div>
            <h1>My Orders</h1>
            <p>Loading your orders...</p>
          </div>
        </div>
      </div>
    );
  }

  // ==================================================
  // MAIN UI
  // ==================================================

  return (
    <div className="page orders-page">

      <div className="commerce-heading"><div><p className="commerce-kicker">YOUR PURCHASES</p><h1>Your orders</h1><p>Track deliveries, view invoices, and manage your payments.</p></div><button className="commerce-primary" onClick={() => navigate("/products")}>Continue shopping</button></div>
      <section className="commerce-stats" aria-label="Order summary">
        <div><small>Total orders</small><strong>{accountSummary?.total_orders ?? totalOrders}</strong></div>
        <div><small>On the way</small><strong>{accountSummary?.on_the_way ?? 0}</strong></div>
        <div><small>Delivered</small><strong>{accountSummary?.delivered ?? 0}</strong></div>
        <div><small>Outstanding UPI</small><strong>&#8377;{formatAmount(accountSummary?.outstanding_upi ?? paymentSummary.outstandingAmount)}</strong><span>Credit balances are separate</span></div>
      </section>
      <div className="orders-tools commerce-panel">
        <form onSubmit={event => { event.preventDefault(); setSearch(searchInput.trim()); }}><label className="sr-only" htmlFor="order-search">Search all order numbers</label><input id="order-search" type="search" maxLength={100} placeholder="Search all orders by order number" value={searchInput} onChange={event => setSearchInput(event.target.value)} /><button type="submit">Search orders</button></form>
        <label><span className="sr-only">Order status</span><select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="">All statuses</option>{["PLACED","CONFIRMED","DELIVERY_ASSIGNED","OUT_FOR_DELIVERY","DELIVERY_ATTEMPTED","DELIVERED","CANCELLED"].map(value => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
        <button onClick={handleRefresh} disabled={refreshing}>{refreshing ? "Refreshing..." : "Refresh"}</button>
      </div>
      <p className="commerce-footnote">{demoPayments ? "Demo payments simulate UPI payments. No money is transferred." : "For external UPI payments, your distributor confirms receipt after the transfer settles."}</p>

      {/* MESSAGES */}

      {error && (
        <div className="error-message">
          {error}

          <button
            type="button"
            className="secondary-button"
            onClick={() => fetchOrders(page)}
          >
            Retry
          </button>
        </div>
      )}

      {paymentError && (
        <div style={styles.errorMessage}>
          {paymentError}

          <button
            type="button"
            onClick={() => setPaymentError("")}
            style={styles.closeButton}
          >
            ×
          </button>
        </div>
      )}

      {successMessage && (
        <div style={styles.successMessage}>
          <strong>✓ {successMessage}</strong>
          <p>
            This is a test payment record, not a verified UPI transfer.
          </p>

          <button
            type="button"
            onClick={() => setSuccessMessage("")}
            style={styles.closeButton}
          >
            ×
          </button>
        </div>
      )}

      {/* EMPTY STATE */}

      {!error && orders.length === 0 && (
        <div className="empty-state">
          <h3>{search || statusFilter ? "No matching orders" : "No orders yet"}</h3>

          <p>Your placed orders will appear here.</p>

          <button
            type="button"
            className="add-cart-button"
            onClick={() => navigate("/products")}
          >
            Browse Products
          </button>
        </div>
      )}

      {/* ORDER LIST */}

      {orders.length > 0 && (
        <>
          <div className="orders-list">

            {orders.map((order, index) => {
              const orderId =
                order.id || order.order_id || order.orderId;

              const orderNumber =
                order.order_number ||
                order.orderNumber ||
                orderId ||
                "N/A";

              const status = order.status || "UNKNOWN";

              const totalAmount =
                order.total_amount ??
                order.totalAmount ??
                order.total ??
                0;

              const paymentMethod = (
                order.payment_method ||
                order.paymentMethod ||
                "N/A"
              ).toUpperCase();

              const paymentStatus = (
                order.payment_status ||
                order.paymentStatus ||
                "N/A"
              ).toUpperCase();

              const orderDate =
                order.placed_at ||
                order.created_at ||
                order.createdAt ||
                order.order_date ||
                order.orderDate;

              const isPaid = paymentStatus === "PAID";

              const canPay =
                demoPayments && paymentMethod === "UPI" &&
                !isPaid &&
                status.toUpperCase() !== "CANCELLED";

              return (
                <article
                  className="order-card"
                  key={orderId || `${orderNumber}-${index}`}
                >

                  <div className="order-card-header">

                    <div>
                      <span className="order-label">
                        Order Number
                      </span>

                      <h3>{orderNumber}</h3>
                    </div>

                    <span
                      className={`order-status ${getStatusClass(status)}`}
                    >
                      {status.replaceAll("_", " ")}
                    </span>

                  </div>

                  <OrderProgress status={status.toUpperCase()} />
                  <div className="order-card-details">

                    <div className="order-detail">
                      <span>Order Date</span>
                      <strong>{formatDate(orderDate)}</strong>
                    </div>

                    <div className="order-detail">
                      <span>Total Amount</span>
                      <strong>₹{formatAmount(totalAmount)}</strong>
                    </div>

                    <div className="order-detail">
                      <span>Payment Method</span>
                      <strong>{paymentMethod}</strong>
                    </div>

                    <div className="order-detail">
                      <span>Payment Status</span>

                      <strong
                        style={{
                          color: isPaid ? "#15803d" : "#b45309",
                        }}
                      >
                        {paymentStatus}
                      </strong>
                    </div>

                  </div>

                  <div className="order-card-footer">

                    <button
                      type="button"
                      className="order-details-button"
                      onClick={() => {
                        if (orderId) {
                          navigate(`/orders/${orderId}`);
                        }
                      }}
                      disabled={!orderId}
                    >
                      View Details →
                    </button>

                    {canPay && (
                      <button
                        type="button"
                        onClick={() => { setTransactionReference(`DEMO-${Date.now()}`); setPaymentError(""); setPaymentOrder(order); }}
                        disabled={payingOrderId !== null || refreshing}
                        style={styles.payButton}
                      >
                        {payingOrderId === orderId
                          ? "Recording..."
                          : "Pay Now (Test) →"}
                      </button>
                    )}

                    {["OUT_FOR_DELIVERY","DELIVERY_ATTEMPTED"].includes(status.toUpperCase()) && <button className="commerce-primary" onClick={() => navigate(`/orders/${order.id}`)}>Confirm goods received</button>}
                    {isPaid && (
                      <span style={styles.paidBadge}>
                        ✓ Payment Completed
                      </span>
                    )}

                    {paymentMethod === "CREDIT" && !isPaid && (
                      <span style={styles.creditBadge}>
                        {paymentStatus === "CREDIT_DECLINED" ? "Pay later declined - open details to switch to Pay now" : status === "PLACED" ? "Pay later awaiting approval" : ["DELIVERED","COMPLETED"].includes(status) ? "Credit account" : "Pay later approved"}
                      </span>
                    )}

                  </div>

                </article>
              );
            })}

          </div>

          {/* PAGINATION */}

          <div className="orders-pagination">

            <button
              type="button"
              className="secondary-button"
              disabled={page <= 1 || loading}
              onClick={() => fetchOrders(page - 1)}
            >
              ← Previous
            </button>

            <span>
              Page {pagination.page ?? page} of{" "}
              {Math.max(1, pagination.total_pages ?? 1)}
            </span>

            <button
              type="button"
              className="secondary-button"
              disabled={
                page >= (pagination.total_pages ?? 1) || loading
              }
              onClick={() => fetchOrders(page + 1)}
            >
              Next →
            </button>

          </div>
        </>
      )}

      <dialog ref={paymentDialog} className="commerce-dialog" onCancel={event => { if (payingOrderId) event.preventDefault(); else setPaymentOrder(null); }} onClose={() => setPaymentOrder(null)}>
        <form onSubmit={event => { event.preventDefault(); handlePayNow(paymentOrder); }}>
          <p className="commerce-kicker">DEMO MODE</p><h2>Record a demo payment</h2><p>{paymentOrder?.order_number}</p><strong className="payment-total">&#8377;{formatAmount(paymentOrder?.total_amount)}</strong><p>This records a simulated UPI payment. No money will be transferred.</p>
          <label htmlFor="demo-reference">Test reference (optional)</label><input id="demo-reference" value={transactionReference} maxLength={100} onChange={event => setTransactionReference(event.target.value)} />
          {paymentError && <p role="alert" className="commerce-error">{paymentError}</p>}
          <div className="dialog-actions"><button type="button" disabled={payingOrderId !== null} onClick={() => { paymentDialog.current.close(); setPaymentOrder(null); }}>Cancel</button><button className="commerce-primary" disabled={payingOrderId !== null}>{payingOrderId ? "Recording?" : "Record demo payment"}</button></div>
        </form>
      </dialog>
      {/* PAYMENT HISTORY */}

      <section style={styles.historySection}>

        <div style={styles.sectionHeader}>
          <div>
            <h2 style={styles.sectionTitle}>
              Payment History
            </h2>

            <p style={styles.sectionDescription}>
              Review your previous payment transactions.
            </p>
          </div>
        </div>

        {historyLoading ? (
          <p>Loading payment history...</p>
        ) : historyError ? (
          <div style={styles.errorMessage} role="alert">
            <p>{historyError}</p>
            <button
              type="button"
              className="secondary-button"
              onClick={fetchPaymentHistory}
            >
              Retry Payment History
            </button>
          </div>
        ) : payments.length === 0 ? (
          <div style={styles.emptyHistory}>
            <span>💳</span>
            <h3>No payment transactions found</h3>
            <p>Your completed payments will appear here.</p>
          </div>
        ) : (

          <div style={styles.historyTableWrapper}>

            <table style={styles.historyTable}>

              <thead>
                <tr>
                  <th>Order Number</th>
                  <th>Method</th>
                  <th>Amount</th>
                  <th>Transaction Reference</th>
                  <th>Date</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>

                {payments.map((payment) => (
                  <tr key={payment.payment_id}>

                    <td>
                      <strong>{payment.order_number || "N/A"}</strong>
                    </td>

                    <td>
                      {payment.payment_method || "N/A"}
                    </td>

                    <td>
                      ₹{formatAmount(payment.payment_amount)}
                    </td>

                    <td>
                      {payment.transaction_reference || "N/A"}
                    </td>

                    <td>
                      {formatDate(
                        payment.paid_at || payment.created_at
                      )}
                    </td>

                    <td>
                      <span style={styles.paidBadge}>
                        {payment.payment_status || "N/A"}
                      </span>
                    </td>

                  </tr>
                ))}

              </tbody>

            </table>

          </div>
        )}

      </section>

    </div>
  );
}

// ==================================================
// INLINE STYLES
// ==================================================

const styles = {
  paymentSection: {
    margin: "30px 0",
    padding: "24px",
    borderRadius: "16px",
    background: "#ffffff",
    boxShadow: "0 4px 20px rgba(0,0,0,0.06)",
  },

  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "12px",
    marginBottom: "20px",
  },

  sectionTitle: {
    fontSize: "22px",
    fontWeight: "700",
    margin: 0,
    color: "#172554",
  },

  sectionDescription: {
    color: "#64748b",
    marginTop: "7px",
    fontSize: "14px",
  },

  refreshButton: {
    border: "1px solid #cbd5e1",
    background: "#ffffff",
    padding: "10px 16px",
    borderRadius: "8px",
    cursor: "pointer",
    fontWeight: "600",
  },

  summaryGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
    gap: "16px",
  },

  summaryCard: {
    padding: "20px",
    borderRadius: "12px",
    background: "#f8fafc",
    border: "1px solid #e2e8f0",
  },

  summaryIcon: {
    fontSize: "25px",
  },

  summaryNote: {
    marginTop: "16px",
    color: "#64748b",
    fontSize: "12px",
  },

  testNotice: {
    marginTop: "12px",
    color: "#92400e",
    background: "#fffbeb",
    border: "1px solid #fde68a",
    padding: "10px 12px",
    borderRadius: "8px",
    fontSize: "13px",
  },

  payButton: {
    background: "#2563eb",
    color: "#ffffff",
    border: "none",
    borderRadius: "8px",
    padding: "11px 18px",
    fontWeight: "600",
    cursor: "pointer",
  },

  paidBadge: {
    display: "inline-block",
    color: "#15803d",
    background: "#dcfce7",
    padding: "8px 12px",
    borderRadius: "20px",
    fontSize: "12px",
    fontWeight: "700",
  },

  creditBadge: {
    display: "inline-block",
    color: "#92400e",
    background: "#fef3c7",
    padding: "8px 12px",
    borderRadius: "20px",
    fontSize: "12px",
    fontWeight: "700",
  },

  successMessage: {
    background: "#dcfce7",
    color: "#166534",
    padding: "16px",
    borderRadius: "10px",
    margin: "16px 0",
    position: "relative",
  },

  errorMessage: {
    background: "#fee2e2",
    color: "#991b1b",
    padding: "16px",
    borderRadius: "10px",
    margin: "16px 0",
    position: "relative",
  },

  closeButton: {
    position: "absolute",
    right: "12px",
    top: "8px",
    background: "transparent",
    border: "none",
    fontSize: "22px",
    cursor: "pointer",
  },

  historySection: {
    marginTop: "35px",
    padding: "24px",
    background: "#ffffff",
    borderRadius: "16px",
    boxShadow: "0 4px 20px rgba(0,0,0,0.06)",
  },

  historyTableWrapper: {
    width: "100%",
    overflowX: "auto",
  },

  historyTable: {
    width: "100%",
    borderCollapse: "collapse",
    minWidth: "750px",
    fontSize: "13px",
  },

  emptyHistory: {
    textAlign: "center",
    padding: "35px",
    color: "#64748b",
  },

};

export default Orders;

