const express = require("express");
const router = express.Router();

const {
  getSalesReport,
  getDashboardSummary,
  getProductSalesReport,
  getCategorySalesReport,
  getDealerSalesReport,
  getShopSalesReport,
  getInvoiceReport
} = require("../controllers/reportController");

// Sales report
router.get("/sales", getSalesReport);

// Dashboard
router.get("/dashboard", getDashboardSummary);

// Product sales
router.get("/products", getProductSalesReport);

// Category sales
router.get("/categories", getCategorySalesReport);

// Dealer sales
router.get("/dealers", getDealerSalesReport);

router.get("/shops", getShopSalesReport);

router.get("/invoices", getInvoiceReport);
module.exports = router;