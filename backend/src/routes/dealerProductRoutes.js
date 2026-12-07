const express = require("express");

const {
getDealerProducts,
getMyDealerProducts,
getDealerProductById,
getShopkeeperProducts,
createDealerProduct,
updateDealerProduct,
deleteDealerProduct,
getMyShopkeeperProducts
} = require("../controllers/dealerProductController");

const router = express.Router();

const authenticate = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const dealerVerificationMiddleware = require("../middleware/dealerVerificationMiddleware");
const { getCategories, createNewDealerProduct, updateProductImage } = require("../controllers/catalogController");
router.get("/categories", authenticate, authorizeRoles("DEALER"), dealerVerificationMiddleware, getCategories);
router.post("/new-product", authenticate, authorizeRoles("DEALER"), dealerVerificationMiddleware, createNewDealerProduct);
router.put("/:dealerProductId/image", authenticate, authorizeRoles("DEALER"), dealerVerificationMiddleware, updateProductImage);

// ============================================================
// SHOPKEEPER ROUTES
// ============================================================

// Get products for the currently logged-in shopkeeper.
// No shopkeeper or relationship ID is required from the frontend.
router.get(
"/my-shopkeeper-products",
authenticate,
authorizeRoles("SHOPKEEPER"),
getMyShopkeeperProducts
);

// Get products available through a specific dealer-shopkeeper relationship.
router.get(
"/shopkeeper/:dealerShopkeeperId",
authenticate,
authorizeRoles("SHOPKEEPER"),
getShopkeeperProducts
);

// ============================================================
// DEALER ROUTES
// ============================================================

// Get products belonging to the currently logged-in dealer.
router.get(
"/me",
authenticate,
authorizeRoles("DEALER"),
dealerVerificationMiddleware,
getMyDealerProducts
);

// Get products supplied by a specific dealer.
router.get(
"/dealer/:dealerId",
authenticate,
authorizeRoles("DEALER"),
dealerVerificationMiddleware,
getDealerProducts
);

// Create a dealer product.
router.post(
"/",
authenticate,
authorizeRoles("DEALER"),
dealerVerificationMiddleware,
createDealerProduct
);

// Update a dealer product.
router.put(
"/:dealerProductId",
authenticate,
authorizeRoles("DEALER"),
dealerVerificationMiddleware,
updateDealerProduct
);

// Deactivate a dealer product.
router.delete(
"/:dealerProductId",
authenticate,
authorizeRoles("DEALER"),
dealerVerificationMiddleware,
deleteDealerProduct
);

// Get one dealer product.
// Keep this route after the more specific routes above.
router.get(
"/:dealerProductId",
authenticate,
authorizeRoles("DEALER", "SHOPKEEPER"),
getDealerProductById
);

module.exports = router;
