const express = require("express");

const {
    createInvoiceForOrder,
    getInvoiceById,
    getInvoiceByOrderId,
    generateInvoicePdf
} = require("../controllers/invoiceController");

const router = express.Router();
const authenticate = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const { orderOwnership } = require("../middleware/resourceOwnership");
const pool = require("../config/db");
const { isValidUUID } = require("../utils/validation");
router.use(authenticate, authorizeRoles("SHOPKEEPER", "DEALER"));
router.param("orderId", orderOwnership);
router.param("invoiceId", async (req, res, next) => {
    if (!isValidUUID(req.params.invoiceId)) return res.status(400).json({ message: "Invalid invoice ID" });
    try {
        const result = await pool.query(`SELECT i.id FROM invoices i
          JOIN orders o ON o.id = i.order_id JOIN shops s ON s.id = o.shop_id
          JOIN dealers d ON d.id = o.dealer_id WHERE i.id = $1 AND
          (($3 = 'SHOPKEEPER' AND s.owner_user_id = $2) OR ($3 = 'DEALER' AND d.owner_user_id = $2))`,
          [req.params.invoiceId, req.user.userId, req.user.role]);
        if (!result.rows.length) return res.status(404).json({ message: "Invoice not found" });
        next();
    } catch (error) {
        console.error("Invoice access check failed:", error);
        res.status(500).json({ message: "Unable to verify invoice access" });
    }
});

// Create invoice for delivered order
router.post("/order/:orderId", createInvoiceForOrder);

// Get invoice by order ID
router.get("/order/:orderId", getInvoiceByOrderId);

// Get invoice by invoice ID
router.get("/:invoiceId", getInvoiceById);

// Generate invoice PDF
router.get("/:invoiceId/pdf", generateInvoicePdf);

module.exports = router;
