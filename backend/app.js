const express = require("express");
const cors = require("cors");

const paymentRoutes = require("./src/routes/paymentRoutes");
const cartRoutes = require("./src/routes/cartRoutes");
const orderRoutes = require("./src/routes/orderRoutes");
const deliveryRoutes = require("./src/routes/deliveryRoutes");
const dealerRoutes = require("./src/routes/dealerRoutes");
const invoiceRoutes = require("./src/routes/invoiceRoutes");
const dealerProductRoutes = require("./src/routes/dealerProductRoutes");
const restockRoutes = require("./src/routes/restockRoutes");
const productRoutes = require("./src/routes/productRoutes");
const offerRoutes = require("./src/routes/offerRoutes");
const orderCancellationRoutes =require("./src/routes/orderCancellationRoutes");
const authRoutes = require("./src/routes/authRoutes");
const reportRoutes = require("./src/routes/reportRoutes");
const paymentNotificationRoutes = require("./src/routes/paymentNotificationRoutes");
const creditAccountRoutes = require("./src/routes/creditAccountRoutes");
const dashboardRoutes = require("./src/routes/dashboardRoutes");
const inventoryRoutes = require("./src/routes/inventoryRoutes");
const adminRoutes = require("./src/routes/adminRoutes");
const shopkeeperRoutes = require("./src/routes/shopkeeperRoutes");
const app = express();

app.disable("x-powered-by");
const allowedOrigins = (process.env.CORS_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173")
    .split(",").map(value => value.trim()).filter(Boolean);
app.use(cors({ origin(origin, callback) {
    callback(null, !origin || allowedOrigins.includes(origin));
} }));
app.use("/api/dealer-products", express.json({ limit: "800kb" }));
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb" }));

app.get("/health/live", (req, res) => res.json({ status: "ok" }));
app.get("/health/ready", async (req, res) => {
    try {
        const { rows } = await require("./src/config/db").query(`
            SELECT
                to_regclass('public.users') IS NOT NULL
                AND to_regclass('public.orders') IS NOT NULL
                AND to_regclass('public.inventory_receipts') IS NOT NULL
                AND to_regclass('public.delivery_dispatches') IS NOT NULL
                AND to_regclass('public.delivery_receipts') IS NOT NULL
                AND to_regclass('public.user_notifications') IS NOT NULL
                AND EXISTS (
                    SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'dealer_products' AND column_name = 'image_url'
                )
                AND EXISTS (
                    SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'payment_notification_responses'
                      AND column_name = 'requires_payment_confirmation'
                ) AS ready
        `);
        if (rows[0]?.ready) return res.json({ status: "ready" });
    } catch {
        // Database connection errors produce the same public response.
    }
    return res.status(503).json({ status: "unavailable" });
});

// Routes
const authenticate = require('./src/middleware/authMiddleware');
const receiptWorkflow = require('./src/controllers/receiptWorkflowController');
app.get('/api/notifications', authenticate, receiptWorkflow.getNotifications);
app.patch('/api/notifications/:notificationId/read', authenticate, receiptWorkflow.readNotification);
app.use("/api/auth", authRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/deliveries", deliveryRoutes);
app.use("/api/dealers", dealerRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/invoices", invoiceRoutes);
app.use("/api/products", productRoutes);
app.use("/api/dealer-products", dealerProductRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/restock", restockRoutes);
app.use("/api/offers", offerRoutes);
app.use("/api/orders", orderCancellationRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/payment-notifications",paymentNotificationRoutes);
app.use("/api/credit-accounts", creditAccountRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/shopkeepers", shopkeeperRoutes);

// Health check
app.get("/", (req, res) => {
    res.json({
        message: "B2B Distribution Platform API is running"
    });
});


module.exports = app;
