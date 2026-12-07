const express = require("express");

const {
    getCreditAccountByShopkeeper,
    getCreditLedger,
    getCreditPayments
} = require("../controllers/creditAccountController");

const router = express.Router();
const authenticate = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const { creditOwnership } = require("../middleware/resourceOwnership");
const pool = require("../config/db");
const { isValidUUID } = require("../utils/validation");
router.use(authenticate, authorizeRoles("SHOPKEEPER", "DEALER"));
router.param("creditAccountId", creditOwnership);
router.param("dealerShopkeeperId", async (req, res, next) => {
    if (!isValidUUID(req.params.dealerShopkeeperId)) return res.status(400).json({ message: "Invalid relationship ID" });
    try {
        const result = await pool.query("SELECT id FROM credit_accounts WHERE dealer_shopkeeper_id = $1", [req.params.dealerShopkeeperId]);
        if (!result.rows.length) return res.status(404).json({ message: "Credit account not found" });
        req.params.creditAccountId = result.rows[0].id;
        return creditOwnership(req, res, next);
    } catch (error) {
        console.error("Credit account access check failed:", error);
        return res.status(500).json({ message: "Unable to verify account access" });
    }
});


// Get credit account by shopkeeper
router.get(
    "/shopkeeper/:dealerShopkeeperId",
    getCreditAccountByShopkeeper
);


// Get complete ledger
router.get(
    "/:creditAccountId/ledger",
    getCreditLedger
);


// Get payment history
router.get(
    "/:creditAccountId/payments",
    getCreditPayments
);


module.exports = router;
