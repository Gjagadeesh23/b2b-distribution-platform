const express = require("express");

const authenticate = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const dealerVerificationMiddleware = require("../middleware/dealerVerificationMiddleware");
const deliveryHelperOwnership = require("../middleware/deliveryHelperOwnership");

const {
    assignDelivery,
    startDelivery,
    deliveryAttempt,
    generateDeliveryOTP,
    verifyDeliveryOTP,
    resendDeliveryOTP,
    getMyDeliveries,
    getDealerDeliveryHelpers
} = require("../controllers/deliveryController");

const router = express.Router();
const { orderOwnership } = require("../middleware/resourceOwnership");

// ==========================================
// ASSIGN DELIVERY – ADMIN AND DEALER
// ==========================================

router.post(
    "/assign",
    authenticate,
    authorizeRoles("ADMIN", "DEALER"),
    orderOwnership,
    assignDelivery
);

// ==========================================
// GET ACTIVE DELIVERY HELPERS – DEALER
// ==========================================

router.get(
    "/dealer/helpers",
    authenticate,
    dealerVerificationMiddleware,
    getDealerDeliveryHelpers
);

// ==========================================
// GET MY ASSIGNED DELIVERIES – HELPER
// ==========================================

router.get(
    "/my",
    authenticate,
    authorizeRoles("DELIVERY_HELPER"),
    getMyDeliveries
);

// ==========================================
// START DELIVERY – HELPER
// ==========================================

router.post(
    "/:deliveryId/start",
    authenticate,
    authorizeRoles("DELIVERY_HELPER"),
    deliveryHelperOwnership,
    startDelivery
);

// ==========================================
// RECORD DELIVERY ATTEMPT – HELPER
// ==========================================

router.post(
    "/:deliveryId/attempt",
    authenticate,
    authorizeRoles("DELIVERY_HELPER"),
    deliveryHelperOwnership,
    deliveryAttempt
);

// ==========================================
// GENERATE OTP – HELPER
// ==========================================

router.post(
    "/:deliveryId/generate-otp",
    authenticate,
    authorizeRoles("DELIVERY_HELPER"),
    deliveryHelperOwnership,
    generateDeliveryOTP
);

// ==========================================
// RESEND OTP – HELPER
// ==========================================

router.post(
    "/:deliveryId/resend-otp",
    authenticate,
    authorizeRoles("DELIVERY_HELPER"),
    deliveryHelperOwnership,
    resendDeliveryOTP
);

// ==========================================
// VERIFY OTP – HELPER
// ==========================================

router.post(
    "/:deliveryId/verify-otp",
    authenticate,
    authorizeRoles("DELIVERY_HELPER"),
    deliveryHelperOwnership,
    verifyDeliveryOTP
);

module.exports = router;
