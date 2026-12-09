import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { useAuth } from "../context/authState";

const MAX_CART_VALUE = 5000;

function Checkout() {
  const navigate = useNavigate();

  // Get authenticated user and authentication status
  const { user, loading: authLoading } = useAuth();

  console.log("CHECKOUT USER:", user);
  console.log("CHECKOUT SHOP ID:", user?.shop_id);

  const [items, setItems] = useState([]);
  const [cartTotal, setCartTotal] = useState(0);
  const [subtotal, setSubtotal] = useState(0);
  const [taxTotal, setTaxTotal] = useState(0);
  const [grandTotal, setGrandTotal] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState("UPI");
  const [loading, setLoading] = useState(true);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [error, setError] = useState("");
  const fetchCart = async () => {
  try {
    setLoading(true);
    setError("");

    const response = await api.get("/cart/me");

    console.log("CHECKOUT CART RESPONSE:", response.data);

    const cartItems = Array.isArray(response.data.items)
      ? response.data.items
      : [];

    setItems(cartItems);

    setCartTotal(Number(response.data.cartTotal || 0));
    setSubtotal(Number(response.data.subtotal || 0));
    setTaxTotal(Number(response.data.taxTotal || 0));
    setGrandTotal(Number(response.data.grandTotal || 0));

  } catch (err) {
    console.error("Failed to fetch cart:", err);

    setError(
      err.response?.data?.message ||
      "Unable to load checkout details."
    );
  } finally {
    setLoading(false);
  }
};

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      setLoading(false);
      setError("Please log in to continue.");
      return;
    }

    fetchCart();
  }, [authLoading, user]);

  const isOverLimit = cartTotal > MAX_CART_VALUE;

  const handlePlaceOrder = async () => {
    if (!user?.shop_id) {
      setError("Shop information is missing. Please log in again.");
      console.error("Shop ID missing from authenticated user:", user);
      return;
    }

    if (isOverLimit) {
      setError("Maximum order value is ₹5,000.");
      return;
    }

    try {
      setPlacingOrder(true);
      setError("");

      const response = await api.post(
        `/orders/${user.shop_id}`,
        { paymentMethod }
      );

      const createdOrders = response.data.orders || [];

      const order = createdOrders.length > 0
        ? createdOrders[0].order
        : response.data.order || response.data;

      navigate("/order-success", {
        replace: true,
        state: {
          order,
          orders: createdOrders.map(item => item.order),
          paymentMethod,
          cartTotal: grandTotal,
        },
      });
    } catch (err) {
      console.error("Failed to place order:", err.response?.data || err);
      setError(
        err.response?.data?.message || "Unable to place order."
      );
    } finally {
      setPlacingOrder(false);
    }
  };
  if (loading) {
    return (
      <div className="page checkout-state-page">
        <div className="checkout-state-card">
          <span className="checkout-state-spinner" aria-hidden="true" />
          <h1>Loading checkout</h1>
          <p>Retrieving your cart and order details…</p>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="page checkout-state-page">
        <div className="checkout-state-card">
          <div className="checkout-empty-icon" aria-hidden="true">🛒</div>
          <h1>Your cart is empty</h1>
          <p>Add products to your cart before proceeding to checkout.</p>
          {error && <div className="error-message">{error}</div>}
          <button
            type="button"
            className="checkout-button checkout-state-action"
            onClick={() => navigate("/products")}
          >
            Browse Products
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="checkout-eyebrow">B2B MARKETPLACE · SECURE CHECKOUT</div>
          <h1>Checkout</h1>
          <p>Review your order and select a payment method.</p>
        </div>
        <button
          type="button"
          className="continue-shopping-button checkout-back-button"
          onClick={() => navigate("/cart")}
        >
          ← Back to Cart
        </button>
      </div>

      {error && <div className="error-message">{error}</div>}

      <div className="checkout-layout">
        <div className="checkout-main">
          <section className="checkout-card" aria-labelledby="checkout-items-title">
            <div className="section-header">
              <div>
                <h2 id="checkout-items-title">Order Items</h2>
                <p>
                  {items.length} product{items.length !== 1 ? "s" : ""} in your order
                </p>
              </div>
              <span className="checkout-secure-badge">✓ Order review</span>
            </div>

            <div className="checkout-items">
              {items.map((item) => (
                <div className="checkout-item" key={item.cartItemId}>
                  <div className="checkout-item-thumbnail" aria-hidden="true">📦</div>
                  <div className="checkout-item-info">
                    <h3>{item.productName || "Product"}</h3>
                    <p>₹{Number(item.sellingPrice).toFixed(2)} × {item.quantity}</p>
                  </div>
                  <strong>₹{Number(item.itemTotal).toFixed(2)}</strong>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="checkout-inline-link"
              onClick={() => navigate("/cart")}
            >
              Edit cart items
            </button>
          </section>

          <section className="checkout-card" aria-labelledby="payment-method-title">
            <h2 id="payment-method-title">Payment Method</h2>
            <p className="checkout-description">
              Choose how you would like to pay for this order.
            </p>

            <div className="payment-options">
              <label className={`payment-option ${paymentMethod === "UPI" ? "selected" : ""}`}>
                <input
                  type="radio"
                  name="paymentMethod"
                  value="UPI"
                  checked={paymentMethod === "UPI"}
                  onChange={(event) => setPaymentMethod(event.target.value)}
                />
                <span className="payment-option-icon" aria-hidden="true">↗</span>
                <div>
                  <strong>UPI outside SupplyLane</strong>
                  <p>Arrange payment directly with your distributor after delivery. They confirm receipt after the transfer settles.</p>
                </div>
                <span className="payment-option-check" aria-hidden="true">✓</span>
              </label>

              <label className={`payment-option ${paymentMethod === "CREDIT" ? "selected" : ""}`}>
                <input
                  type="radio"
                  name="paymentMethod"
                  value="CREDIT"
                  checked={paymentMethod === "CREDIT"}
                  onChange={(event) => setPaymentMethod(event.target.value)}
                />
                <span className="payment-option-icon" aria-hidden="true">◷</span>
                <div>
                  <strong>Pay later</strong>
                  <p>Request distributor approval. Approved orders can be delivered and billed to your credit account.</p>
                </div>
                <span className="payment-option-check" aria-hidden="true">✓</span>
              </label>
            </div>
          </section>
        </div>

        <aside className="checkout-summary" aria-labelledby="order-summary-title">
          <h2 id="order-summary-title">Order Summary</h2>
          <div className="checkout-summary-caption">Price details</div>

          <div className="summary-row">
            <span>Products</span>
            <span>{items.length}</span>
          </div>
          <div className="summary-row">
            <span>Subtotal</span>
            <strong>₹{subtotal.toFixed(2)}</strong>
          </div>

          <div className="summary-row">
            <span>GST</span>
            <strong>₹{taxTotal.toFixed(2)}</strong>
          </div>
          <div className="summary-row">
            <span>Payment</span>
            <span>{paymentMethod === "UPI" ? "UPI" : "Credit"}</span>
          </div>
          <div className="checkout-free-delivery">✓ Order total shown upfront</div>
          <div className="summary-divider" />
          <div className="summary-row total-row">
            <span>Grand Total</span>
            <strong>₹{grandTotal.toFixed(2)}</strong>
          </div>

          {isOverLimit && (
            <div className="error-message">
              Maximum order value is ₹5,000. Please reduce your cart value.
            </div>
          )}

          <button
            type="button"
            className="checkout-button"
            onClick={handlePlaceOrder}
            disabled={placingOrder || isOverLimit}
          >
            {placingOrder ? "Placing Order…" : "Place Order →"}
          </button>
          <p className="checkout-terms-note">
            By placing your order, you confirm that the order details are correct.
          </p>
        </aside>
      </div>
    </div>
  );
}

export default Checkout;
