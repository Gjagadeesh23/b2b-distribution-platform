const pool = require("../config/db");

/*
|--------------------------------------------------------------------------
| CREATE OFFER
|--------------------------------------------------------------------------
| POST /api/offers
|--------------------------------------------------------------------------
*/
const createOffer = async (req, res) => {
    try {
        const {
            dealer_product_id,
            offer_type,
            minimum_quantity,
            discount_percentage,
            discount_amount,
            start_at,
            end_at
        } = req.body;

        // Validate required fields
        if (
            !dealer_product_id ||
            !offer_type ||
            minimum_quantity === undefined ||
            !start_at
        ) {
            return res.status(400).json({
                message:
                    "dealer_product_id, offer_type, minimum_quantity and start_at are required"
            });
        }

        // Validate offer type
        if (!["PERCENTAGE", "FLAT_AMOUNT"].includes(offer_type)) {
            return res.status(400).json({
                message: "offer_type must be PERCENTAGE or FLAT_AMOUNT"
            });
        }

        // Validate minimum quantity
        if (Number(minimum_quantity) <= 0) {
            return res.status(400).json({
                message: "minimum_quantity must be greater than 0"
            });
        }

        // Validate discount based on offer type
        if (offer_type === "PERCENTAGE") {
            if (
                discount_percentage === undefined ||
                discount_percentage === null ||
                Number(discount_percentage) <= 0 ||
                Number(discount_percentage) > 100
            ) {
                return res.status(400).json({
                    message:
                        "discount_percentage must be greater than 0 and less than or equal to 100"
                });
            }

            if (
                discount_amount !== undefined &&
                discount_amount !== null
            ) {
                return res.status(400).json({
                    message:
                        "discount_amount must be null for PERCENTAGE offers"
                });
            }
        }

        if (offer_type === "FLAT_AMOUNT") {
            if (
                discount_amount === undefined ||
                discount_amount === null ||
                Number(discount_amount) <= 0
            ) {
                return res.status(400).json({
                    message:
                        "discount_amount must be greater than 0"
                });
            }

            if (
                discount_percentage !== undefined &&
                discount_percentage !== null
            ) {
                return res.status(400).json({
                    message:
                        "discount_percentage must be null for FLAT_AMOUNT offers"
                });
            }
        }

        // Check dealer product
        const dealerProductResult = await pool.query(
            `
            SELECT
                id,
                selling_price,
                status
            FROM dealer_products
            WHERE id = $1
            `,
            [dealer_product_id]
        );

        if (dealerProductResult.rows.length === 0) {
            return res.status(404).json({
                message: "Dealer product not found"
            });
        }

        const dealerProduct = dealerProductResult.rows[0];

        if (dealerProduct.status !== "ACTIVE") {
            return res.status(400).json({
                message: "Dealer product is not active"
            });
        }

        // Validate end date
        if (
            end_at !== undefined &&
            end_at !== null &&
            new Date(end_at) <= new Date(start_at)
        ) {
            return res.status(400).json({
                message: "end_at must be greater than start_at"
            });
        }

        // Create offer
        const result = await pool.query(
            `
            INSERT INTO offers (
                dealer_product_id,
                offer_type,
                minimum_quantity,
                discount_percentage,
                discount_amount,
                start_at,
                end_at,
                status,
                created_at,
                updated_at
            )
            VALUES (
                $1,
                $2,
                $3,
                $4,
                $5,
                $6,
                $7,
                'ACTIVE',
                NOW(),
                NOW()
            )
            RETURNING *
            `,
            [
                dealer_product_id,
                offer_type,
                minimum_quantity,
                offer_type === "PERCENTAGE"
                    ? discount_percentage
                    : null,
                offer_type === "FLAT_AMOUNT"
                    ? discount_amount
                    : null,
                start_at,
                end_at || null
            ]
        );

        return res.status(201).json({
            message: "Offer created successfully",
            offer: result.rows[0]
        });

    } catch (error) {
        console.error("Create offer error:", error);

        return res.status(500).json({
            message: "Failed to create offer"
        });
    }
};

/*
|--------------------------------------------------------------------------
| GET OFFERS BY DEALER PRODUCT
|--------------------------------------------------------------------------
| GET /api/offers/dealer-product/:dealerProductId
|--------------------------------------------------------------------------
*/
const getOffersByDealerProduct = async (req, res) => {
    try {
        const { dealerProductId } = req.params;

        const result = await pool.query(
            `
            SELECT
                id,
                dealer_product_id,
                offer_type,
                minimum_quantity,
                discount_percentage,
                discount_amount,
                start_at,
                end_at,
                status,
                created_at,
                updated_at
            FROM offers
            WHERE dealer_product_id = $1
            ORDER BY created_at DESC
            `,
            [dealerProductId]
        );

        return res.status(200).json({
            message: "Offers retrieved successfully",
            offers: result.rows
        });

    } catch (error) {
        console.error("Get offers error:", error);

        return res.status(500).json({
            message: "Failed to retrieve offers"
        });
    }
};

// GET /api/offers/:offerId
const getOfferById = async (req, res) => {
    try {
        const { offerId } = req.params;

        const result = await pool.query(
            `
            SELECT
                id,
                dealer_product_id,
                offer_type,
                minimum_quantity,
                discount_percentage,
                discount_amount,
                start_at,
                end_at,
                status,
                created_at,
                updated_at
            FROM offers
            WHERE id = $1
            `,
            [offerId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Offer not found"
            });
        }

        res.status(200).json({
            message: "Offer retrieved successfully",
            offer: result.rows[0]
        });

    } catch (error) {
        console.error("Get offer by ID error:", error);

        res.status(500).json({
            message: "Failed to retrieve offer"
        });
    }
};

/*
|--------------------------------------------------------------------------
| UPDATE OFFER
|--------------------------------------------------------------------------
| PUT /api/offers/:offerId
|--------------------------------------------------------------------------
*/
const updateOffer = async (req, res) => {
    try {
        const { offerId } = req.params;

        const {
            minimum_quantity,
            discount_percentage,
            discount_amount,
            start_at,
            end_at,
            status
        } = req.body;

        // Check if offer exists
        const existingResult = await pool.query(
            `
            SELECT
                id,
                offer_type,
                minimum_quantity,
                discount_percentage,
                discount_amount,
                start_at,
                end_at,
                status
            FROM offers
            WHERE id = $1
            `,
            [offerId]
        );

        if (existingResult.rows.length === 0) {
            return res.status(404).json({
                message: "Offer not found"
            });
        }

        const existingOffer = existingResult.rows[0];

        // Validate minimum quantity
        if (
            minimum_quantity !== undefined &&
            Number(minimum_quantity) <= 0
        ) {
            return res.status(400).json({
                message: "minimum_quantity must be greater than 0"
            });
        }

        // Validate status
        if (
            status !== undefined &&
            !["ACTIVE", "INACTIVE", "EXPIRED"].includes(status)
        ) {
            return res.status(400).json({
                message: "status must be ACTIVE, INACTIVE or EXPIRED"
            });
        }

        // Validate discount according to existing offer type
        if (existingOffer.offer_type === "PERCENTAGE") {

            if (
                discount_percentage !== undefined &&
                (
                    Number(discount_percentage) <= 0 ||
                    Number(discount_percentage) > 100
                )
            ) {
                return res.status(400).json({
                    message:
                        "discount_percentage must be greater than 0 and less than or equal to 100"
                });
            }

            if (
                discount_amount !== undefined &&
                discount_amount !== null
            ) {
                return res.status(400).json({
                    message:
                        "discount_amount must be null for PERCENTAGE offers"
                });
            }
        }

        if (existingOffer.offer_type === "FLAT_AMOUNT") {

            if (
                discount_amount !== undefined &&
                Number(discount_amount) <= 0
            ) {
                return res.status(400).json({
                    message:
                        "discount_amount must be greater than 0"
                });
            }

            if (
                discount_percentage !== undefined &&
                discount_percentage !== null
            ) {
                return res.status(400).json({
                    message:
                        "discount_percentage must be null for FLAT_AMOUNT offers"
                });
            }
        }

        // Validate dates
        const finalStartAt =
            start_at !== undefined
                ? start_at
                : existingOffer.start_at;

        const finalEndAt =
            end_at !== undefined
                ? end_at
                : existingOffer.end_at;

        if (
            finalEndAt !== null &&
            new Date(finalEndAt) <= new Date(finalStartAt)
        ) {
            return res.status(400).json({
                message: "end_at must be greater than start_at"
            });
        }

        const result = await pool.query(
            `
            UPDATE offers
            SET
                minimum_quantity = COALESCE($1, minimum_quantity),
                discount_percentage = $2,
                discount_amount = $3,
                start_at = COALESCE($4, start_at),
                end_at = $5,
                status = COALESCE($6, status),
                updated_at = NOW()
            WHERE id = $7
            RETURNING *
            `,
            [
                minimum_quantity !== undefined
                    ? minimum_quantity
                    : null,

                existingOffer.offer_type === "PERCENTAGE"
                    ? (
                        discount_percentage !== undefined
                            ? discount_percentage
                            : existingOffer.discount_percentage
                    )
                    : null,

                existingOffer.offer_type === "FLAT_AMOUNT"
                    ? (
                        discount_amount !== undefined
                            ? discount_amount
                            : existingOffer.discount_amount
                    )
                    : null,

                start_at !== undefined
                    ? start_at
                    : null,

                end_at !== undefined
                    ? end_at
                    : existingOffer.end_at,

                status !== undefined
                    ? status
                    : null,

                offerId
            ]
        );

        return res.status(200).json({
            message: "Offer updated successfully",
            offer: result.rows[0]
        });

    } catch (error) {
        console.error("Update offer error:", error);

        return res.status(500).json({
            message: "Failed to update offer"
        });
    }
};
module.exports = {
    createOffer,
    getOffersByDealerProduct,
    getOfferById,
    updateOffer

};