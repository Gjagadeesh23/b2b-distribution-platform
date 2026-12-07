const express = require("express");

const router = express.Router();
const authenticate = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const { creditOwnership } = require("../middleware/resourceOwnership");
router.use(authenticate, authorizeRoles("SHOPKEEPER"));
router.param("notificationId", creditOwnership);

const {
  respondToPaymentNotification
} = require("../controllers/paymentNotificationController");

router.post(
  "/:notificationId/respond",
  respondToPaymentNotification
);

module.exports = router;
