const express = require("express");

const {
getProducts,
getProductById,
createProduct,
updateProduct,
deactivateProduct
} = require("../controllers/productController");

const router = express.Router();
const authenticate = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");

// Get all active products
router.get("/", getProducts);

// Get product by ID
router.get("/:productId", getProductById);

// Create product
router.post("/", authenticate, authorizeRoles("ADMIN"), createProduct);

// Update product
router.put("/:productId", authenticate, authorizeRoles("ADMIN"), updateProduct);

// Deactivate product
router.delete("/:productId", authenticate, authorizeRoles("ADMIN"), deactivateProduct);

module.exports = router;
