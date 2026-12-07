const express = require("express");

const {
  getCreditAccount,
  getLedger,
  recordPayment,
  schedulePaymentNotification,
  getPaymentNotifications,
  respondToPaymentNotification,
  recordOrderPayment,
  getShopkeeperPaymentHistory,
  generatePaymentReceiptPdf,
  getPaymentDashboardMetrics,
  getMyCreditAccounts

} = require("../controllers/paymentController");

const authenticate = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");

const router = express.Router();
const { creditOwnership } = require("../middleware/resourceOwnership");
router.param("creditAccountId", creditOwnership);
router.param("notificationId", creditOwnership);

// All payment routes require authentication.
router.use(authenticate);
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
  schedulePaymentNotification
);

// Retrieve payment reminders.
router.get(
  "/account/:creditAccountId/notifications",
  authorizeRoles("SHOPKEEPER", "DEALER"),
  getPaymentNotifications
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
  recordOrderPayment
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
