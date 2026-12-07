const express = require("express");

const {
  registerShopkeeper
} = require("../controllers/shopkeeperController");

const router = express.Router();

router.post("/register", registerShopkeeper);

module.exports = router;