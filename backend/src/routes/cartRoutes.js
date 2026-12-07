const express = require("express");

const {
  addToCart,
  getCart,
  updateCartItem,
  removeCartItem
} = require("../controllers/cartController");

const authenticate = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");

const router = express.Router();

// All cart operations require an authenticated shopkeeper.
router.use(authenticate);
router.use(authorizeRoles("SHOPKEEPER"));

// GET the logged-in shopkeeper's cart.
// Keep this route before any parameterized GET route.
router.get("/me", getCart);

// ADD a product to the logged-in shopkeeper's cart.
router.post("/items", addToCart);

// UPDATE a cart item's quantity.
router.put("/items/:cartItemId", updateCartItem);

// REMOVE an item from the cart.
router.delete("/items/:cartItemId", removeCartItem);

module.exports = router;