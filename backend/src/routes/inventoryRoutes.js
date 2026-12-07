const express = require("express");

const router = express.Router();

const {
    getDealerInventory,
    addInventoryStock,
    updateLowStockThreshold,
    updateTargetStockLevel

} = require("../controllers/inventoryController");

const authenticate = require("../middleware/authMiddleware");
const dealerVerification = require("../middleware/dealerVerificationMiddleware");
const { getStockReceipts } = require("../controllers/stockReceiptController");
router.use(authenticate, dealerVerification);
router.get("/receipts", getStockReceipts);

// Get inventory for the logged-in dealer
router.get(
    "/me",
    authenticate,
    getDealerInventory
);

// Add stock to a product
router.post(
    "/add-stock",
    authenticate,
    addInventoryStock
);

// Update the low-stock threshold
router.patch(
    "/threshold/:dealerProductId",
    authenticate,
    updateLowStockThreshold
);

router.put(
    "/target-stock",
    authenticate,
    updateTargetStockLevel
);

module.exports = router;
