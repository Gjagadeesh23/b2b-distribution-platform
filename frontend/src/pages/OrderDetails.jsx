import { useState, useEffect, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import api from "../services/api";
import ProductPhoto from "../components/ProductPhoto";
import DeliveryReceipt from "../components/DeliveryReceipt";
import "./OrderDetails.css";
import { useAuth } from "../context/authState";
function OrderDetails() {
    const navigate = useNavigate();
    const { user, guest } = useAuth();
    const { orderId } = useParams();
    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [invoiceLoading, setInvoiceLoading] = useState(false);
    const [error, setError] = useState("");
    const [invoiceError, setInvoiceError] = useState("");
    const [confirming, setConfirming] = useState(false);
    const [actionMessage, setActionMessage] = useState("");
    const [actionError, setActionError] = useState("");
    const [paymentReference, setPaymentReference] = useState("");
    const [paymentConfirmed, setPaymentConfirmed] = useState(false);
    const [recordingPayment, setRecordingPayment] = useState(false);

    const fetchOrder = useCallback(async () => {
      try {
        setLoading(true);
        setError("");

        const response = await api.get(`/orders/${orderId}`);



        const receivedOrder =
          response.data.order ||
          response.data.data ||
          response.data;

        setOrder(receivedOrder);
      } catch (err) {
        console.error("Failed to fetch order:", err);

        setError(
          err.response?.data?.message ||
            "Unable to load order details."
        );
      } finally {
        setLoading(false);
      }
    }, [orderId]);

    useEffect(() => {
      if (orderId) {
        fetchOrder();
      }
    }, [orderId, fetchOrder]);

    async function confirmExternalPayment(event) {
      event.preventDefault();
      if (recordingPayment || !paymentConfirmed) return;
      setRecordingPayment(true);
      setActionError("");
      setActionMessage("");
      try {
        const { data } = await api.post(`/payments/orders/${orderId}/confirm-external`, {
          payment_amount: totalAmount,
          transaction_reference: paymentReference.trim(),
        });
        setOrder(current => ({ ...current, payment_status: data.order.payment_status }));
        setActionMessage(data.message);
        setPaymentReference("");
        setPaymentConfirmed(false);
      } catch (err) {
        setActionError(err.response?.data?.message || "Unable to confirm payment.");
      } finally {
        setRecordingPayment(false);
      }
    }

    const formatDate = (date) => {
      if (!date) {
        return "N/A";
      }

      return new Date(date).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    };

  const formatAmount = (amount) => {
    return `₹${Number(amount || 0).toFixed(2)}`;
  };

  const formatPaymentMethod = (method) => {
    if (method === "CREDIT") {
      return "Pay Later / Credit";
    }

    if (method === "UPI") {
      return "UPI";
    }

    return method || "N/A";
  };

  const getStatusClass = (status) => {
    switch (status) {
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

      case "DELIVERY_ATTEMPTED":
        return "status-attempted";

      default:
        return "status-default";
    }
  };

  const getCurrentStep = (status) => {
    switch (status) {
      case "PLACED":
        return 1;

      case "CONFIRMED":
      case "DELIVERY_ASSIGNED":
        return 2;

      case "OUT_FOR_DELIVERY":
        return 3;

      case "DELIVERY_ATTEMPTED":
        return 4;

      case "DELIVERED":
        return 5;

      default:
        return 1;
    }
  };

  const handleConfirmOrder = async () => {
    try {
      setConfirming(true);
      setActionMessage("");
      setActionError("");

      const response = await api.patch(
        `/orders/${orderId}/confirm`
      );

      setActionMessage(
        response.data.message || "Order confirmed successfully."
      );

      // Refresh order details to display the updated status.
      await fetchOrder();

    } catch (err) {
      console.error("Order confirmation failed:", err);

      setActionError(
        err.response?.data?.message ||
          "Unable to confirm this order."
      );
    } finally {
      setConfirming(false);
    }
  };

  const changeCreditChoice = async action => {
    setConfirming(true);
    setActionMessage("");
    setActionError("");
    try {
      const response = await api.patch(`/orders/${orderId}/${action}`);
      setActionMessage(response.data.message);
      await fetchOrder();
    } catch (error) {
      setActionError(error.response?.data?.message || "Unable to update the payment choice.");
    } finally {
      setConfirming(false);
    }
  };

  const downloadInvoice = async () => {
    try {
      setInvoiceLoading(true);
      setInvoiceError("");

      // Create the delivered order invoice if missing, or reuse the existing one.
      const invoiceResponse = await api.post(
        `/invoices/order/${orderId}`
      );



      const invoice =
        invoiceResponse.data.invoice ||
        invoiceResponse.data.data ||
        invoiceResponse.data;

      const invoiceId =
        invoice?.id ||
        invoice?.invoice_id ||
        invoice?.invoiceId;

      if (!invoiceId) {
        throw new Error(
          "Invoice has not been generated for this order yet."
        );
      }

      // Download invoice PDF
      const pdfResponse = await api.get(
        `/invoices/${invoiceId}/pdf`,
        {
          responseType: "blob",
          params: { downloadedAt: Date.now() },
        }
      );

      const blob = new Blob(
        [pdfResponse.data],
        {
          type: "application/pdf",
        }
      );

      const url = window.URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = url;
      const downloadStamp = new Date().toISOString().replace(/[:.]/g, "-");
      link.download = `Invoice-${orderNumber}-${downloadStamp}.pdf`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.URL.revokeObjectURL(url);

    } catch (err) {
      console.error(
        "Failed to download invoice:",
        err
      );

      setInvoiceError(
        (err.response?.status === 404 ? "This order could not be found. Refresh the page and try again." : err.response?.data?.message) ||
          err.message ||
          "Unable to download invoice."
      );
    } finally {
      setInvoiceLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="page">
        <div className="loading-state">
          <div className="loading-spinner"></div>
          <h2>Loading order details...</h2>
          <p>Please wait while we fetch your order.</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page">

        <div className="page-header">
          <div>
            <h1>Order Details</h1>
            <p>Unable to load this order.</p>
          </div>

          <button
            className="secondary-button"
            onClick={() => navigate(user?.role === "DEALER" ? "/dealer-orders" : "/orders")}
          >
            ← Back to Orders
          </button>
        </div>

        <div className="error-message">
          {error}
        </div>

      </div>
    );
  }

  if (!order) {
    return (
      <div className="page">

        <div className="empty-state">
          <h2>Order not found</h2>

          <p>
            The requested order could not be found.
          </p>

          <button
            className="primary-button"
            onClick={() => navigate(user?.role === "DEALER" ? "/dealer-orders" : "/orders")}
          >
            Back to Orders
          </button>
        </div>

      </div>
    );
  }

  const orderNumber =
    order.order_number ||
    order.orderNumber ||
    order.id;

  const status =
    order.status || "N/A";

  const totalAmount = Number(
    order.total_amount ??
      order.totalAmount ??
      0
  );

  const subtotal = Number(
    order.subtotal ?? 0
  );

  const taxAmount = Number(
    order.tax_amount ??
      order.taxAmount ??
      0
  );

  const discountAmount = Number(
    order.discount_amount ??
      order.discountAmount ??
      0
  );

  const paymentMethod =
    order.payment_method ||
    order.paymentMethod ||
    "N/A";

  const paymentStatus =
    order.payment_status ||
    order.paymentStatus ||
    "N/A";

  const createdAt =
    order.created_at ||
    order.createdAt ||
    order.placed_at ||
    order.placedAt;

  const items =
    order.items ||
    order.order_items ||
    order.orderItems ||
    [];

  const currentStep = getCurrentStep(status);

  const delivery =
    order.delivery || null;

  return (
    <div className="page order-details-page">

      {/* TOP HEADER */}

      <div className="order-details-top">

        <button
          className="back-button"
          onClick={() => navigate(user?.role === "DEALER" ? "/dealer-orders" : "/orders")}
        >
          ← Back to Orders
        </button>

        {status === "DELIVERED" && (
        <button
          className="invoice-button"
          onClick={downloadInvoice}
          disabled={invoiceLoading}
        >
          {invoiceLoading
            ? "Preparing Invoice..."
            : "🧾 Download Invoice"}
        </button>
      )}

      </div>

      {status === "DELIVERED" && invoiceError && (
        <div className="invoice-error">
          {invoiceError}
        </div>
      )}

      {/* ORDER HEADER */}

      <div className="order-hero-card">

        <div>

          <span className="order-label">
            ORDER NUMBER
          </span>

          <h1>
            {orderNumber}
          </h1>

          <p>
            Placed on {formatDate(createdAt)}
          </p>

        </div>

        <span
          className={`order-status large-status ${getStatusClass(
            status
          )}`}
        >
          {status.replaceAll("_", " ")}
        </span>

      </div>

      {user?.role === "DEALER" && status === "PLACED" && paymentStatus !== "CREDIT_DECLINED" && (
        <div className="confirm-order-section">
          <div><h3>{paymentMethod === "CREDIT" ? "Pay later approval requested" : "Order awaiting confirmation"}</h3>
          <p>{paymentMethod === "CREDIT" ? "Approve to make this order ready for delivery. Its bill becomes outstanding after delivery." : "Review the order details and confirm it to proceed with warehouse dispatch."}</p></div>
          <div className="credit-decision-actions">
            <button className="confirm-order-button" onClick={handleConfirmOrder} disabled={confirming}>{confirming ? "Updating..." : paymentMethod === "CREDIT" ? "Approve Pay later & confirm" : "Confirm order"}</button>
            {paymentMethod === "CREDIT" && <button className="commerce-secondary" onClick={() => changeCreditChoice("decline-pay-later")} disabled={confirming}>Decline Pay later</button>}
          </div>
        </div>
      )}
      {paymentMethod === "CREDIT" && status !== "CANCELLED" && <section className="commerce-panel credit-order-info">
        <h3>{paymentStatus === "CREDIT_DECLINED" ? "Pay later declined" : status === "PLACED" ? "Awaiting Pay later approval" : ["DELIVERED","COMPLETED"].includes(status) ? "Credit purchase delivered" : "Pay later approved"}</h3>
        <p>{paymentStatus === "CREDIT_DECLINED" ? "The distributor declined this payment option. Switch to Pay now to continue with the same order." : status === "PLACED" ? "The distributor must approve this request before arranging delivery." : ["DELIVERED","COMPLETED"].includes(status) ? "This purchase has been added to the distributor credit account. Review the ledger for the remaining balance." : "This order is approved for warehouse dispatch. You can track it in payment management, and its bill becomes outstanding once you confirm all goods received."}</p>
        {user?.role === "SHOPKEEPER" && paymentStatus === "CREDIT_DECLINED" && status === "PLACED" && <button className="commerce-primary" disabled={confirming} onClick={() => changeCreditChoice("pay-now")}>Switch to Pay now</button>}
        {user?.role === "SHOPKEEPER" && <button className="commerce-secondary" onClick={() => navigate("/payments")}>Open payment management</button>}
      </section>}
      {paymentMethod === "UPI" && paymentStatus !== "PAID" && status !== "CANCELLED" && (
        user?.role === "DEALER" && !guest && ["DELIVERED", "COMPLETED"].includes(status) ? (
          <section className="commerce-panel credit-order-info">
            <h3>Confirm external UPI payment</h3>
            <p>Check that {formatAmount(totalAmount)} has settled in your account before confirming this order.</p>
            <form className="payment-form" onSubmit={confirmExternalPayment}>
              <label htmlFor="external-upi-reference">UPI transaction reference</label>
              <input id="external-upi-reference" maxLength={100} value={paymentReference} onChange={event => setPaymentReference(event.target.value)} required />
              <label><input type="checkbox" checked={paymentConfirmed} onChange={event => setPaymentConfirmed(event.target.checked)} required /> I verified the settled transfer.</label>
              <button className="commerce-primary" disabled={recordingPayment || !paymentConfirmed}>
                {recordingPayment ? "Confirming…" : "Confirm payment received"}
              </button>
            </form>
          </section>
        ) : user?.role === "SHOPKEEPER" && (
          <p className="commerce-panel credit-order-info">Arrange the UPI transfer with your distributor. They’ll update this order after confirming receipt.</p>
        )
      )}

      <DeliveryReceipt order={order} role={user?.role} onUpdated={fetchOrder}/>
      {actionMessage && (
        <div className="success-message">
          {actionMessage}
        </div>
      )}

      {actionError && (
        <div className="error-message">
          {actionError}
        </div>
      )}

      {status !== "DELIVERED" && status !== "CANCELLED" && (
        <div className="invoice-pending-message">
          <span className="invoice-pending-icon">🧾</span>

          <div>
            <strong>Invoice available after delivery</strong>
            <p>
              Your invoice will be available to download once your
              order has been successfully delivered.
            </p>
          </div>
        </div>
      )}

      {/* ORDER PROGRESS */}

      {status !== "CANCELLED" && (
        <div className="order-details-card">

          <div className="section-header">

            <div>
              <h2>Order Progress</h2>

              <p>
                Track the current status of your order.
              </p>
            </div>

          </div>

          <div className="order-progress">

            <div
              className={`progress-step ${
                currentStep >= 1
                  ? "completed"
                  : ""
              }`}
            >
              <div className="progress-circle">
                ✓
              </div>

              <span>Order Placed</span>
            </div>

            <div
              className={`progress-line ${
                currentStep >= 2
                  ? "completed"
                  : ""
              }`}
            ></div>

            <div
              className={`progress-step ${
                currentStep >= 2
                  ? "completed"
                  : ""
              }`}
            >
              <div className="progress-circle">
                {currentStep >= 2 ? "✓" : "2"}
              </div>

              <span>Confirmed</span>
            </div>

            <div
              className={`progress-line ${
                currentStep >= 3
                  ? "completed"
                  : ""
              }`}
            ></div>

            <div
              className={`progress-step ${
                currentStep >= 3
                  ? "completed"
                  : ""
              }`}
            >
              <div className="progress-circle">
                {currentStep >= 3 ? "✓" : "3"}
              </div>

              <span>Out for Delivery</span>
            </div>

            <div
              className={`progress-line ${
                currentStep >= 5
                  ? "completed"
                  : ""
              }`}
            ></div>

            <div
              className={`progress-step ${
                currentStep >= 5
                  ? "completed"
                  : ""
              }`}
            >
              <div className="progress-circle">
                {currentStep >= 5 ? "✓" : "4"}
              </div>

              <span>Delivered</span>
            </div>

          </div>

          {delivery && (
            <div className="delivery-info">

              <div>
                <span>Delivery Status</span>

                <strong>
                  {delivery.status
                    ?.replaceAll("_", " ") ||
                    "N/A"}
                </strong>
              </div>

              {delivery.delivered_at && (
                <div>
                  <span>Delivered At</span>

                  <strong>
                    {formatDate(
                      delivery.delivered_at
                    )}
                  </strong>
                </div>
              )}

            </div>
          )}

        </div>
      )}

      {/* ORDER SUMMARY */}

      <div className="order-details-card">

        <div className="section-header">

          <div>
            <h2>Order Summary</h2>

            <p>
              Complete information about this order.
            </p>
          </div>

        </div>

        <div className="order-summary-grid">

          <div>
            <span>Order Date</span>

            <strong>
              {formatDate(createdAt)}
            </strong>
          </div>

          <div>
            <span>Payment Method</span>

            <strong>
              {formatPaymentMethod(paymentMethod)}
            </strong>
          </div>

          <div>
            <span>Payment Status</span>

            <strong className="payment-status-value">
              {paymentStatus}
            </strong>
          </div>

          <div>
            <span>Order Status</span>

            <strong>
              {status.replaceAll("_", " ")}
            </strong>
          </div>

        </div>

      </div>

      {/* ORDER ITEMS */}

      <div className="order-details-card">

        <div className="section-header">

          <div>
            <h2>Order Items</h2>

            <p>
              Products included in this order.
            </p>
          </div>

          <span className="item-count">
            {items.length}{" "}
            {items.length === 1
              ? "Item"
              : "Items"}
          </span>

        </div>

        {items.length === 0 ? (
          <div className="empty-state">
            <p>
              No item details were returned for this order.
            </p>
          </div>
        ) : (
          <div className="order-items-list">

            {items.map((item, index) => {

              const productName =
                item.product_name ||
                item.productName ||
                item.name ||
                "Product";

              const brand =
                item.brand || "";

              const unit =
                item.unit || "";

              const packSize =
                item.pack_size ||
                item.packSize ||
                "";

              const quantity = Number(
                item.quantity || 0
              );

              const sellingPrice = Number(
                item.unit_price ??
                  item.selling_price ??
                  item.sellingPrice ??
                  item.price ??
                  0
              );

              const itemTotal = Number(
                item.line_total ??
                  item.item_total ??
                  item.itemTotal ??
                  quantity * sellingPrice
              );

              return (
                <div
                  className="order-item-card"
                  key={
                    item.id ||
                    item.order_item_id ||
                    index
                  }
                >

                  <ProductPhoto product={{ name: productName, image_url: item.image_url }} />

                  <div className="order-item-info">

                    <h3>
                      {productName}
                    </h3>

                    {brand && (
                      <span>
                        {brand}
                      </span>
                    )}

                    <p>
                      {packSize
                        ? `${packSize} `
                        : ""}
                      {unit}
                    </p>

                  </div>

                  <div className="order-item-quantity">

                    <span>Quantity</span>

                    <strong>
                      {quantity}
                    </strong>

                  </div>

                  <div className="order-item-price">

                    <span>
                      {formatAmount(
                        sellingPrice
                      )} × {quantity}
                    </span>

                    <strong>
                      {formatAmount(
                        itemTotal
                      )}
                    </strong>

                  </div>

                </div>
              );
            })}

          </div>
        )}

      </div>

      {/* PAYMENT SUMMARY */}

      <div className="order-details-card">

        <div className="section-header">

          <div>
            <h2>Payment Summary</h2>

            <p>
              Breakdown of your order amount.
            </p>
          </div>

        </div>

        <div className="payment-summary">

          <div>
            <span>Subtotal</span>

            <strong>
              {formatAmount(subtotal)}
            </strong>
          </div>

          <div>
            <span>Discount</span>

            <strong className="discount-value">
              - {formatAmount(discountAmount)}
            </strong>
          </div>

          <div>
            <span>Tax</span>

            <strong>
              {formatAmount(taxAmount)}
            </strong>
          </div>

          <div className="payment-total">

            <span>Total Amount</span>

            <strong>
              {formatAmount(totalAmount)}
            </strong>

          </div>

        </div>

      </div>

      {/* BOTTOM ACTIONS */}

      <div className="order-details-actions">
        <button
          className="order-action-btn back-orders-btn"
          onClick={() =>
            navigate(user?.role === "DEALER" ? "/dealer-orders" : "/orders")
          }
        >
          ← Back to Orders
        </button>

        {user?.role === "DEALER" ? (
          <button
            className="order-action-btn dashboard-btn"
            onClick={() => navigate("/dealer-dashboard")}
          >
            Back to Dealer Dashboard →
          </button>
        ) : (
          <button
            className="order-action-btn shopping-btn"
            onClick={() => navigate("/products")}
          >
            Continue Shopping →
          </button>
        )}
      </div>

    </div>
  );
}

export default OrderDetails;
