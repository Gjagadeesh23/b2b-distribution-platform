const express = require("express");

const {
    cancelOrder
} = require("../controllers/cancellationController");

const router = express.Router();
const authenticate = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const { orderOwnership } = require("../middleware/resourceOwnership");
router.use(authenticate, authorizeRoles("SHOPKEEPER", "DEALER"));
router.param("orderId", orderOwnership);


// ============================================================
// CANCEL ORDER
// ============================================================

router.post(
    "/:orderId/cancel",
    cancelOrder
);


module.exports = router;
