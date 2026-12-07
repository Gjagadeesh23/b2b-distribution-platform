const express = require("express");

const {
  registerDealer
} = require("../controllers/dealerController");

const router = express.Router();

// Register a new dealer
router.post("/register", registerDealer);

module.exports = router;