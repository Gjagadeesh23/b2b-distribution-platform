import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";

const MAX_CART_VALUE = 5000;

function Cart() {
  const navigate = useNavigate();

  const [items, setItems] = useState([]);
  const [cartTotal, setCartTotal] = useState(0);

  const [loading, setLoading] = useState(true);
  const [updatingItem, setUpdatingItem] = useState(null);
  const [removingItem, setRemovingItem] = useState(null);

  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const fetchCart = async () => {
    try {
      setLoading(true);
      setError("");
      const response = await api.get("/cart/me");
      setItems(response.data.items || []);
      setCartTotal(Number(response.data.cartTotal || 0));
    } catch (err) {
      console.error("Failed to fetch cart:", err);

      setError(
        err.response?.data?.message ||
          "Unable to load cart."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCart();
  }, []);

  const updateQuantity = async (cartItemId, newQuantity) => {
    if (newQuantity < 1) {
      return;
    }

    try {
      setUpdatingItem(cartItemId);
      setError("");
      setSuccessMessage("");

      await api.put(`/cart/items/${cartItemId}`, {
        quantity: newQuantity,
      });

      await fetchCart();

      setSuccessMessage("Cart updated successfully.");
    } catch (err) {
      console.error("Failed to update cart:", err);

      setError(
        err.response?.data?.message ||
          "Unable to update cart."
      );
    } finally {
      setUpdatingItem(null);
    }
  };

  const removeItem = async (cartItemId) => {
    try {
      setRemovingItem(cartItemId);
      setError("");
      setSuccessMessage("");

      await api.delete(`/cart/items/${cartItemId}`);

      await fetchCart();

      setSuccessMessage("Item removed from cart.");
    } catch (err) {
      console.error("Failed to remove cart item:", err);

      setError(
        err.response?.data?.message ||
          "Unable to remove item."
      );
    } finally {
      setRemovingItem(null);
    }
  };

  const isOverLimit = cartTotal > MAX_CART_VALUE;

  if (loading) {
    return (
      <div className="page">
        <div className="cart-loading">
          <div className="loading-spinner"></div>
          <h2>Loading your cart...</h2>
          <p>Please wait while we fetch your cart.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page">

      {/* PAGE HEADER */}

      <div className="page-header">
        <div>
          <h1>Shopping Cart</h1>
          <p>
            Review your products before placing the order.
          </p>
        </div>

        <button
          className="secondary-button"
          onClick={() => navigate("/products")}
        >
          ← Continue Shopping
        </button>
      </div>

      {/* ERROR */}

      {error && (
        <div className="error-message">
          <span>⚠️</span>
          {error}
        </div>
      )}

      {/* SUCCESS */}

      {successMessage && (
        <div className="success-message">
          <span>✓</span>
          {successMessage}
        </div>
      )}

      {/* EMPTY CART */}

      {items.length === 0 ? (
        <div className="cart-empty-card">

          <div className="empty-cart-icon">
            🛒
          </div>

          <h2>Your cart is empty</h2>

          <p>
            You haven't added any products to your cart yet.
          </p>

          <button
            className="primary-button"
            onClick={() => navigate("/products")}
          >
            Browse Products
          </button>

        </div>
      ) : (

        /* CART CONTENT */

        <div className="cart-layout">

          {/* LEFT SIDE */}

          <div className="cart-items-section">

            <div className="cart-section-header">
              <div>
                <h2>Cart Items</h2>
                <p>
                  {items.length}{" "}
                  {items.length === 1 ? "product" : "products"} in
                  your cart
                </p>
              </div>
            </div>

            {items.map((item) => {

const itemTotal = Number(
                item.itemTotal || 0
              );

              const quantity = Number(
                item.quantity || 0
              );

              return (
                <div
                  className="cart-item-card"
                  key={item.cartItemId}
                >

                  {/* PRODUCT ICON */}

                  <div className="cart-product-icon">
                    🛍️
                  </div>
                <div className="cart-item-info">

                    <h3>
                        {item.productName || "Product"}
                    </h3>

                    <p className="cart-price">
                        ₹{Number(item.sellingPrice).toFixed(2)} per item
                    </p>
                </div>

                  {/* QUANTITY */}

                  <div className="cart-quantity-section">

                    <span className="quantity-label">
                      Quantity
                    </span>

                    <div className="quantity-control">

                      <button
                        onClick={() =>
                          updateQuantity(
                            item.cartItemId,
                            quantity - 1
                          )
                        }
                        disabled={
                          quantity <= 1 ||
                          updatingItem === item.cartItemId
                        }
                      >
                        −
                      </button>

                      <span>
                        {updatingItem === item.cartItemId
                          ? "..."
                          : quantity}
                      </span>

                      <button
                        onClick={() =>
                          updateQuantity(
                            item.cartItemId,
                            quantity + 1
                          )
                        }
                        disabled={
                          updatingItem === item.cartItemId
                        }
                      >
                        +
                      </button>

                    </div>

                  </div>

                  {/* ITEM TOTAL */}

                  <div className="cart-item-total">

                    <span>Total</span>

                    <strong>
                      ₹{itemTotal.toFixed(2)}
                    </strong>

                  </div>

                  {/* REMOVE */}

                  <button
                    className="remove-button"
                    onClick={() =>
                      removeItem(item.cartItemId)
                    }
                    disabled={
                      removingItem === item.cartItemId
                    }
                  >
                    {removingItem === item.cartItemId
                      ? "Removing..."
                      : "Remove"}
                  </button>

                </div>
              );
            })}

          </div>

          {/* RIGHT SIDE - ORDER SUMMARY */}

          <aside className="cart-summary">

            <h2>Order Summary</h2>

            <div className="summary-row">
              <span>Products</span>
              <span>{items.length}</span>
            </div>

            <div className="summary-row">
              <span>Subtotal</span>
              <strong>
                ₹{cartTotal.toFixed(2)}
              </strong>
            </div>

            <div className="summary-divider"></div>

            <div className="summary-row total-row">
              <span>Total</span>
              <strong>
                ₹{cartTotal.toFixed(2)}
              </strong>
            </div>

            {/* ORDER LIMIT */}

            <div className="cart-limit">

              <div className="limit-header">
                <span>Order limit</span>
                <span>
                  ₹{cartTotal.toFixed(0)} / ₹
                  {MAX_CART_VALUE}
                </span>
              </div>

              <div className="limit-bar">
                <div
                  className="limit-progress"
                  style={{
                    width: `${Math.min(
                      (cartTotal / MAX_CART_VALUE) * 100,
                      100
                    )}%`,
                  }}
                ></div>
              </div>

            </div>

            {isOverLimit && (
              <div className="cart-limit-error">
                Maximum order value is ₹5,000.
                Please reduce your cart value.
              </div>
            )}

            <button
              className="checkout-button"
              disabled={
                isOverLimit ||
                items.length === 0
              }
              onClick={() => {
                if (!isOverLimit) {
                  navigate("/checkout");
                }
              }}
            >
              Proceed to Checkout
              <span>→</span>
            </button>

            <button
              className="continue-shopping-button"
              onClick={() =>
                navigate("/products")
              }
            >
              Continue Shopping
            </button>

          </aside>

        </div>
      )}

    </div>
  );
}

export default Cart;
