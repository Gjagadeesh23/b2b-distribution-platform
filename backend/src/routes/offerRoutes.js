const express = require("express");

const {
    createOffer,
    getOffersByDealerProduct,
    getOfferById,
    updateOffer
} = require("../controllers/offerController");


const router = express.Router();

// Create offer
router.post("/", createOffer);

// Get offer by ID
router.get(
    "/:offerId",
    getOfferById
);

// Get offers for a dealer product
router.get(
    "/dealer-product/:dealerProductId",
    getOffersByDealerProduct
);

// Update offer
router.put(
    "/:offerId",
    updateOffer
);

module.exports = router;