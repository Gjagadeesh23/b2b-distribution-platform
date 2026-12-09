const express = require("express");

const {
  getCreditAccount,
  getLedger,
  recordPayment,
  confirmReminderPayment,
  respondToPaymentNotification,
  recordOrderPayment,
  confirmExternalOrderPayment,
  getShopkeeperPaymentHistory,
  generatePaymentReceiptPdf,
  getPaymentDashboardMetrics,
  getMyCreditAccounts

} = require("../controllers/paymentController");

const authenticate = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const { demoPaymentsEnabled, requireDemoPayments, guardPaymentResponse } = require("../middleware/demoPayments");

const router = express.Router();
const reminders = require("../controllers/paymentReminderController");
const { creditOwnership } = require("../middleware/resourceOwnership");
router.param("creditAccountId", creditOwnership);
router.param("notificationId", creditOwnership);

// All payment routes require authentication.
router.use(authenticate);
router.get("/reminders/accounts", authorizeRoles("DEALER"), reminders.dealerAccounts);
router.post("/reminders/:notificationId/reply", authorizeRoles("SHOPKEEPER"), reminders.reply);
router.post("/account/:creditAccountId/reminders/:responseId/confirm-payment", authorizeRoles("DEALER"), confirmReminderPayment);
router.get("/capabilities", authorizeRoles("SHOPKEEPER"), (req, res) => {
  res.json({ demo_payments_enabled: demoPaymentsEnabled() });
});
const { getMyBills } = require('../controllers/billsController');
router.get('/bills', authorizeRoles('SHOPKEEPER'), getMyBills);

/*
|--------------------------------------------------------------------------
| Credit Account
|--------------------------------------------------------------------------
*/

// Shopkeepers and dealers can view credit account details.
router.get(
  "/account/:creditAccountId",
  authorizeRoles("SHOPKEEPER", "DEALER"),
  getCreditAccount
);

/*
|--------------------------------------------------------------------------
| Ledger
|--------------------------------------------------------------------------
*/

router.get(
  "/account/:creditAccountId/ledger",
  authorizeRoles("SHOPKEEPER", "DEALER"),
  getLedger
);

/*
|--------------------------------------------------------------------------
| Direct Payment
|--------------------------------------------------------------------------
*/

// Shopkeepers record payments against outstanding credit.
router.post(
  "/account/:creditAccountId",
  authorizeRoles("SHOPKEEPER"),
  requireDemoPayments,
  recordPayment
);

/*
|--------------------------------------------------------------------------
| Payment Notifications
|--------------------------------------------------------------------------
*/

// Schedule a payment reminder.
router.post(
  "/account/:creditAccountId/notifications",
  authorizeRoles("DEALER"),
  reminders.schedule
);

// Retrieve payment reminders.
router.get(
  "/account/:creditAccountId/notifications",
  authorizeRoles("SHOPKEEPER", "DEALER"),
  reminders.list
);

/*
|--------------------------------------------------------------------------
| Notification Response
|--------------------------------------------------------------------------
*/

// Shopkeepers respond to payment reminders.
router.post(
  "/notifications/:notificationId/respond",
  authorizeRoles("SHOPKEEPER"),
  guardPaymentResponse,
  respondToPaymentNotification
);

/*
|--------------------------------------------------------------------------
| Order Payment
|--------------------------------------------------------------------------
*/

// Retrieve authenticated shopkeeper's payment history.
router.get(
  "/orders/history",
  authorizeRoles("SHOPKEEPER"),
  getShopkeeperPaymentHistory
);

// Shopkeepers record payments for their orders.
router.post(
  "/orders/:orderId",
  authorizeRoles("SHOPKEEPER"),
  requireDemoPayments,
  recordOrderPayment
);

router.post(
  "/orders/:orderId/confirm-external",
  authorizeRoles("DEALER"),
  confirmExternalOrderPayment
);
/*
|--------------------------------------------------------------------------
| PAYMENT RECEIPT PDF
|--------------------------------------------------------------------------
*/

router.get(
  "/account/:creditAccountId/receipts/:paymentId/pdf",
  authorizeRoles("SHOPKEEPER", "DEALER"),
  generatePaymentReceiptPdf
);
// Payment dashboard metrics
router.get(
  "/account/:creditAccountId/metrics",
  authorizeRoles("SHOPKEEPER", "DEALER"),
  getPaymentDashboardMetrics
);
// Retrieve all credit accounts belonging to logged-in shopkeeper
router.get(
  "/my-accounts",
  authorizeRoles("SHOPKEEPER"),
  getMyCreditAccounts
);

module.exports = router;
