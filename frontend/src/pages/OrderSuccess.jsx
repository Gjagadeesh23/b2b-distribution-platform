import { Navigate, useLocation, useNavigate, Link } from "react-router-dom";

function OrderSuccess() {
  const navigate = useNavigate();
  const location = useLocation();

  const { order, orders = [], paymentMethod, cartTotal } = location.state || {};

  const orderNumber =
    order?.order_number ||
    order?.orderNumber ||
    order?.id ||
    "Confirmed";

  const totalAmount = orders.length ? orders.reduce((sum, item) => sum + Number(item.total_amount || 0), 0) : Number(
    order?.total_amount ??
      order?.totalAmount ??
      cartTotal ??
      0
  );

  const payment =
    order?.payment_method ||
    order?.paymentMethod ||
    paymentMethod ||
    "N/A";

  const orderStatus = order?.status || "PLACED";

  const formattedPayment =
    payment === "CREDIT"
      ? "Pay Later / Credit"
      : payment;

  const formattedStatus = String(orderStatus).replaceAll("_", " ");

  if (!order && !orders.length) return <Navigate to="/orders" replace />;

  return (
    <main className="page order-success-page">
      <div className="success-page">

        {/* Success Hero */}
        <section className="success-hero">
          <div className="success-decoration success-decoration-one" />
          <div className="success-decoration success-decoration-two" />

          <div className="success-icon-wrapper">
            <div className="success-icon" aria-label="Success">
              ✓
            </div>
          </div>

          <span className="success-badge">
            <span className="success-badge-dot" />
            ORDER CONFIRMED
          </span>

          <h1>Order placed successfully!</h1>

          <p className="success-description">
            Thank you for shopping with us. Your order has been
            received and is now being processed.
          </p>

          <div className="success-order-reference">
            <span>YOUR ORDER REFERENCE</span>
            <strong>{orderNumber}</strong>
          </div>
        </section>

        {orders.length > 1 && <section className="commerce-panel"><h2>{orders.length} distributor orders created</h2><p>Your checkout was split into separate orders for each distributor.</p>{orders.map(item => <p key={item.id}><Link to={`/orders/${item.id}`}>{item.order_number} ?</Link></p>)}</section>}
        {/* Order Summary */}
        <section className="order-success-card">
          <div className="success-card-heading">
            <div>
              <span className="success-section-eyebrow">
                ORDER SUMMARY
              </span>
              <h2>Your purchase at a glance</h2>
            </div>

            <span className="success-summary-icon">📦</span>
          </div>

          <div className="success-details-grid">
            <div className="success-detail">
              <div className="success-detail-icon amount-icon">
                ₹
              </div>

              <div className="success-detail-content">
                <span>Total Amount</span>
                <strong className="success-amount">
                  ₹{totalAmount.toLocaleString("en-IN", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </strong>
              </div>
            </div>

            <div className="success-detail">
              <div className="success-detail-icon payment-icon">
                ↗
              </div>

              <div className="success-detail-content">
                <span>Payment Method</span>
                <strong>{formattedPayment}</strong>
              </div>
            </div>

            <div className="success-detail">
              <div className="success-detail-icon status-icon">
                ✓
              </div>

              <div className="success-detail-content">
                <span>Order Status</span>
                <strong>
                  <span className="success-order-status">
                    {formattedStatus}
                  </span>
                </strong>
              </div>
            </div>
          </div>

          <div className="success-confirmation-note">
            <span className="success-note-icon">✓</span>

            <div>
              <strong>What's next?</strong>
              <p>
                You can view your order details and follow its progress
                anytime from your My Orders page.
              </p>
            </div>
          </div>
        </section>

        {/* Next Steps */}
        <section className="success-next-step">
          <div className="success-next-icon">🚚</div>

          <div className="success-next-content">
            <h3>Your order journey starts here</h3>
            <p>
              Keep track of your order, check its status, and stay
              updated as your purchase moves toward delivery.
            </p>
          </div>
        </section>

        {/* Actions */}
        <div className="success-actions">
          <button
            type="button"
            className="success-primary-button"
            onClick={() => navigate("/orders")}
          >
            <span>View My Orders</span>
            <span className="success-button-arrow">→</span>
          </button>

          <button
            type="button"
            className="success-secondary-button"
            onClick={() => navigate("/products")}
          >
            <span>＋</span>
            Continue Shopping
          </button>
        </div>

        <p className="success-footer-note">
          Thank you for choosing our distribution platform.
        </p>

      </div>
    </main>
  );
}

export default OrderSuccess;