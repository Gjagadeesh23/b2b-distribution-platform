const express = require("express");

const authenticate = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");

const {
    placeOrder,
    confirmOrder,
    getShopOrders,
    getDealerOrders,
    getDealerOrderSummary,
    getOrderById,
    cancelOrder,
    assignDelivery,
    startDelivery,
    deliveryAttempt,
    verifyDeliveryOtp,
    resendDeliveryOtp
} = require("../controllers/orderController");

const { getProductSales } = require('../controllers/productSalesController');
const router = express.Router();
const { orderOwnership } = require("../middleware/resourceOwnership");
router.use(authenticate);
router.param("orderId", orderOwnership);
router.get('/dealer/product-sales', authorizeRoles('DEALER'), getProductSales);

// ==================================================
// DEALER ORDER ROUTES
// ==================================================

router.get(
  "/dealer/summary",
  authenticate,
  authorizeRoles("DEALER"),
  getDealerOrderSummary
);

router.get(
  "/dealer",
  authenticate,
  authorizeRoles("DEALER"),
  getDealerOrders
);

// ==================================================
// SHOPKEEPER ORDER ROUTES
// ==================================================

router.get(
  "/shop/:shopId",
  authenticate,
  authorizeRoles("SHOPKEEPER"),
  getShopOrders
);

router.post(
  "/:shopId",
  authenticate,
  authorizeRoles("SHOPKEEPER"),
  placeOrder
);

// ==================================================
// ORDER DETAILS AND STATUS
// ==================================================

router.get("/:orderId", getOrderById);
const receiptWorkflow = require('../controllers/receiptWorkflowController');
router.get('/:orderId/receipt', authorizeRoles('DEALER','SHOPKEEPER'), receiptWorkflow.getReceipt);
router.post('/:orderId/dispatch', authorizeRoles('DEALER'), receiptWorkflow.dispatchOrder);
router.post('/:orderId/receipt', authorizeRoles('SHOPKEEPER'), receiptWorkflow.confirmReceipt);
router.post('/:orderId/delivery-issues', authorizeRoles('SHOPKEEPER'), receiptWorkflow.reportIssue);
router.patch('/:orderId/delivery-issues/:issueId', authorizeRoles('SHOPKEEPER','DEALER'), receiptWorkflow.updateIssue);
const { declinePayLater, switchToPayNow } = require('../controllers/creditDecisionController');
router.patch('/:orderId/decline-pay-later', authorizeRoles('DEALER'), declinePayLater);
router.patch('/:orderId/pay-now', authorizeRoles('SHOPKEEPER'), switchToPayNow);

router.patch(
  "/:orderId/confirm",
  authenticate,
  authorizeRoles("DEALER"),
  confirmOrder
);

router.patch(
  "/:orderId/cancel",
  authenticate,
  authorizeRoles("DEALER"),
  cancelOrder
);

// ==================================================
// DELIVERY ROUTES
// ==================================================

router.patch("/:orderId/assign-delivery", authorizeRoles("DEALER"), assignDelivery);

router.patch("/:orderId/start-delivery", authorizeRoles("DELIVERY_HELPER"), startDelivery);

router.patch("/:orderId/delivery-attempt", authorizeRoles("DELIVERY_HELPER"), deliveryAttempt);

router.patch("/:orderId/verify-otp", authorizeRoles("DELIVERY_HELPER"), verifyDeliveryOtp);

router.patch("/:orderId/resend-otp", authorizeRoles("DELIVERY_HELPER"), resendDeliveryOtp);

module.exports = router;
