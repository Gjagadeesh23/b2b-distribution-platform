const pool = require("../config/db");

// GET all active products supplied by a dealer
const getDealerProducts = async (req, res) => {
    try {
        const { dealerId } = req.params;

        const result = await pool.query(
        `
        SELECT
            dp.id AS dealer_product_id,
            dp.dealer_id,
            dp.product_id,
            dp.sku,
            dp.selling_price,
            dp.image_url,
            dp.status AS dealer_product_status,

            d.business_name,
            u.email AS dealer_email,
            u.phone AS dealer_phone,
            u.role AS dealer_role,

            p.name,
            p.brand,
            p.description,
            p.unit,
            p.pack_size,
            p.gst_rate,
            p.status AS product_status

        FROM dealer_products dp

        JOIN dealers d
            ON d.id = dp.dealer_id

        JOIN users u
            ON u.id = d.owner_user_id

        JOIN products p
            ON p.id = dp.product_id

        WHERE dp.dealer_id = $1
            AND dp.status = 'ACTIVE'
            AND p.status = 'ACTIVE'

        ORDER BY p.name ASC
        `,
        [dealerId]
      );

        res.status(200).json({
            count: result.rows.length,
            dealer_products: result.rows
        });

    } catch (error) {
        console.error("Get dealer products error:", error);

        res.status(500).json({
            message: "Failed to fetch dealer products"
        });
    }
};

const getMyDealerProducts = async (req, res) => {
try {
const userId = req.user.userId;


    // Find the dealer associated with the logged-in user
    const dealerResult = await pool.query(
        `
        SELECT id
        FROM dealers
        WHERE owner_user_id = $1
        `,
        [userId]
    );

    if (dealerResult.rows.length === 0) {
        return res.status(404).json({
            message: "Dealer account not found"
        });
    }

    const dealerId = dealerResult.rows[0].id;

    // Fetch the dealer's active products
    const result = await pool.query(
        `
        SELECT
            dp.id AS dealer_product_id,
            dp.dealer_id,
            dp.product_id,
            dp.sku,
            dp.selling_price,
            dp.image_url,
            dp.status AS dealer_product_status,

            d.business_name,
            u.email AS dealer_email,
            u.phone AS dealer_phone,
            u.role AS dealer_role,

            p.name,
            p.brand,
            p.description,
            p.unit,
            p.pack_size,
            p.gst_rate,
            p.status AS product_status

        FROM dealer_products dp

        JOIN dealers d
            ON d.id = dp.dealer_id

        JOIN users u
            ON u.id = d.owner_user_id

        JOIN products p
            ON p.id = dp.product_id

        WHERE dp.dealer_id = $1
            AND p.status = 'ACTIVE'

        ORDER BY p.name ASC
        `,
        [dealerId]
    );

    return res.status(200).json({
        count: result.rows.length,
        dealer_products: result.rows
    });

} catch (error) {
    console.error("Get my dealer products error:", error);

    return res.status(500).json({
        message: "Failed to fetch your products"
    });
}


};


// GET one dealer product
const getDealerProductById = async (req, res) => {
    try {
        const { dealerProductId } = req.params;

        const result = await pool.query(
            `
            SELECT
                dp.id AS dealer_product_id,
                dp.dealer_id,
                dp.product_id,
                dp.sku,
                dp.selling_price,
            dp.image_url,
                dp.status AS dealer_product_status,

                d.verification_status,

                p.name,
                p.brand,
                p.description,
                p.unit,
                p.pack_size,
                p.gst_rate,
                p.status AS product_status

            FROM dealer_products dp

            JOIN dealers d
                ON d.id = dp.dealer_id

            JOIN products p
                ON p.id = dp.product_id

            WHERE dp.id = $1
            `,
            [dealerProductId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Dealer product not found"
            });
        }

        const dealerProduct = result.rows[0];

        // Only verified dealers' products are available.
        if (dealerProduct.verification_status !== "VERIFIED") {
            return res.status(403).json({
                message: "This dealer is not verified.",
                verification_status: dealerProduct.verification_status
            });
        }

        // Do not expose inactive products through this endpoint.
        if (
            dealerProduct.dealer_product_status !== "ACTIVE" ||
            dealerProduct.product_status !== "ACTIVE"
        ) {
            return res.status(404).json({
                message: "This product is not available."
            });
        }

        // Remove the internal verification field from the response.
        delete dealerProduct.verification_status;

        return res.status(200).json({
            dealer_product: dealerProduct
        });

    } catch (error) {
        console.error("Get dealer product error:", error);

        return res.status(500).json({
            message: "Failed to fetch dealer product"
        });
    }
};

// GET products available to a shopkeeper from all linked distributors
const getShopkeeperProducts = async (req, res) => {
    try {
        const { dealerShopkeeperId } = req.params;

        if (!dealerShopkeeperId) {
            return res.status(400).json({
                message: "dealerShopkeeperId is required"
            });
        }

        // Step 1: Verify the requested shopkeeper-distributor relationship.
        const relationshipResult = await pool.query(
            `
            SELECT
                id,
                dealer_id,
                shop_id,
                status
            FROM dealer_shopkeepers
            WHERE id = $1
            `,
            [dealerShopkeeperId]
        );

        if (relationshipResult.rows.length === 0) {
            return res.status(404).json({
                message: "Shopkeeper-distributor relationship not found"
            });
        }

        const relationship = relationshipResult.rows[0];

        if (relationship.status !== "ACTIVE") {
            return res.status(400).json({
                message: "Shopkeeper-distributor relationship is not active"
            });
        }

        // Step 2: Fetch active products from all distributors
        // associated with the same shop.
        const result = await pool.query(
            `
            SELECT
                ds.id AS dealer_shopkeeper_id,
                ds.dealer_id,
                ds.shop_id,

                d.business_name AS distributor_name,

                dp.id AS dealer_product_id,
                dp.product_id,
                dp.sku,
                dp.selling_price,
            dp.image_url,

                p.name,
                p.brand,
                p.description,
                p.unit,
                p.pack_size,
                p.gst_rate,

                COALESCE(i.physical_quantity, 0)
                    AS physical_quantity,

                COALESCE(i.reserved_quantity, 0)
                    AS reserved_quantity,

                COALESCE(i.in_transit_quantity, 0)
                    AS in_transit_quantity,

                GREATEST(
                    COALESCE(i.physical_quantity, 0)
                    - COALESCE(i.reserved_quantity, 0),
                    0
                ) AS available_quantity

            FROM dealer_shopkeepers ds

            JOIN dealers d
                ON d.id = ds.dealer_id

            JOIN dealer_products dp
                ON dp.dealer_id = ds.dealer_id

            JOIN products p
                ON p.id = dp.product_id

            LEFT JOIN inventory i
                ON i.dealer_product_id = dp.id

            WHERE ds.shop_id = $1
              AND ds.status = 'ACTIVE'
              AND d.verification_status = 'VERIFIED'
              AND dp.status = 'ACTIVE'
              AND p.status = 'ACTIVE'

            ORDER BY
                p.name ASC,
                dp.selling_price ASC,
                d.business_name ASC
            `,
            [relationship.shop_id]
        );

        return res.status(200).json({
            count: result.rows.length,
            shopkeeper_products: result.rows
        });

    } catch (error) {
        console.error("Get shopkeeper products error:", error);

        return res.status(500).json({
            message: "Failed to fetch shopkeeper products"
        });
    }
};

// POST /api/dealer-products
const { addExistingDealerProduct: createDealerProduct } = require("./catalogController");

const updateDealerProduct = async (req, res) => {
    const client = await pool.connect();
    let transactionStarted = false;

    try {
        const { dealerProductId } = req.params;
        const dealerId = req.dealer?.id;

        const {
            sku,
            selling_price,
            status,
            changed_by = null
        } = req.body;

        if (!dealerId) {
            return res.status(403).json({
                message: "Verified dealer information is unavailable"
            });
        }

        // Validate selling price.
        if (selling_price !== undefined) {
            const price = Number(selling_price);

            if (!Number.isFinite(price) || price <= 0) {
                return res.status(400).json({
                    message: "selling_price must be a valid number greater than 0"
                });
            }
        }

        // Validate status.
        if (
            status !== undefined &&
            !["ACTIVE", "INACTIVE"].includes(status)
        ) {
            return res.status(400).json({
                message: "status must be ACTIVE or INACTIVE"
            });
        }

        await client.query("BEGIN");
        transactionStarted = true;

        // Only allow the dealer to update their own product.
        const existingResult = await client.query(
            `
            SELECT
                id,
                dealer_id,
                product_id,
                sku,
                selling_price,
                status
            FROM dealer_products
            WHERE id = $1
              AND dealer_id = $2
            FOR UPDATE
            `,
            [dealerProductId, dealerId]
        );

        if (existingResult.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(404).json({
                message: "Dealer product not found for this dealer"
            });
        }

        const existingProduct = existingResult.rows[0];
        const oldPrice = Number(existingProduct.selling_price);

        const priceChanged =
            selling_price !== undefined &&
            Number(selling_price) !== oldPrice;

        // Update the product.
        const result = await client.query(
            `
            UPDATE dealer_products
            SET
                sku = CASE
                    WHEN $1::boolean THEN $2
                    ELSE sku
                END,
                selling_price = COALESCE($3, selling_price),
                status = COALESCE($4, status),
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $5
              AND dealer_id = $6
            RETURNING
                id,
                dealer_id,
                product_id,
                sku,
                selling_price,
                status,
                created_at,
                updated_at
            `,
            [
                sku !== undefined,
                sku ?? null,
                selling_price !== undefined
                    ? Number(selling_price)
                    : null,
                status ?? null,
                dealerProductId,
                dealerId
            ]
        );

        // Record price history only if the price actually changed.
        if (priceChanged) {
            await client.query(
                `
                UPDATE price_history
                SET effective_to =
                    CURRENT_TIMESTAMP - INTERVAL '1 millisecond'
                WHERE dealer_product_id = $1
                  AND effective_to IS NULL
                `,
                [dealerProductId]
            );

            await client.query(
                `
                INSERT INTO price_history (
                    dealer_product_id,
                    old_price,
                    new_price,
                    effective_from,
                    effective_to,
                    changed_by,
                    created_at
                )
                VALUES (
                    $1,
                    $2,
                    $3,
                    CURRENT_TIMESTAMP,
                    NULL,
                    $4,
                    CURRENT_TIMESTAMP
                )
                `,
                [
                    dealerProductId,
                    oldPrice,
                    Number(selling_price),
                    changed_by
                ]
            );
        }

        await client.query("COMMIT");
        transactionStarted = false;

        return res.status(200).json({
            message: priceChanged
                ? "Product price updated and history recorded successfully"
                : "Dealer product updated successfully",
            dealer_product: result.rows[0],
            price_history_recorded: priceChanged
        });

    } catch (error) {
        if (transactionStarted) {
            try {
                await client.query("ROLLBACK");
            } catch (rollbackError) {
                console.error("Rollback failed:", rollbackError);
            }
        }

        console.error("Update dealer product error:", error);

        return res.status(500).json({
            message: "Failed to update dealer product"
        });

    } finally {
        client.release();
    }
};

// DELETE /api/dealer-products/:dealerProductId
const deleteDealerProduct = async (req, res) => {
    try {
        const { dealerProductId } = req.params;

        // Get the verified dealer from the middleware.
        const dealerId = req.dealer.id;

        // Check that the product belongs to this dealer.
        const existingResult = await pool.query(
            `
            SELECT
                id,
                dealer_id,
                product_id,
                status
            FROM dealer_products
            WHERE id = $1
              AND dealer_id = $2
            `,
            [dealerProductId, dealerId]
        );

        if (existingResult.rows.length === 0) {
            return res.status(404).json({
                message: "Dealer product not found."
            });
        }

        // Check whether the product is already inactive.
        if (existingResult.rows[0].status === "INACTIVE") {
            return res.status(400).json({
                message: "Dealer product is already inactive."
            });
        }

        // Deactivate the product belonging to this dealer.
        const result = await pool.query(
            `
            UPDATE dealer_products
            SET
                status = 'INACTIVE',
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $1
              AND dealer_id = $2
            RETURNING
                id,
                dealer_id,
                product_id,
                sku,
                selling_price,
                status,
                created_at,
                updated_at
            `,
            [dealerProductId, dealerId]
        );

        return res.status(200).json({
            message: "Dealer product deactivated successfully.",
            dealer_product: result.rows[0]
        });

    } catch (error) {
        console.error("Delete dealer product error:", error);

        return res.status(500).json({
            message: "Failed to deactivate dealer product."
        });
    }
};

const getMyShopkeeperProducts = async (req, res) => {
  try {
    // Step 1: Get the logged-in user's ID from the verified JWT.
    const userId = req.user.userId;

    // Step 2: Find the shop owned by the logged-in user.
    const shopResult = await pool.query(
      `
      SELECT id
      FROM shops
      WHERE owner_user_id = $1
        AND status = 'ACTIVE'
      LIMIT 1
      `,
      [userId]
    );

    if (shopResult.rows.length === 0) {
      return res.status(404).json({
        message: "No active shop found for the logged-in user"
      });
    }

    const shopId = shopResult.rows[0].id;

    // Step 3: Fetch products from active distributor relationships.
    const result = await pool.query(
      `
      SELECT
        ds.id AS dealer_shopkeeper_id,
        ds.dealer_id,
        ds.shop_id,
        d.business_name AS distributor_name,

        dp.id AS dealer_product_id,
        dp.product_id,
        dp.sku,
        dp.selling_price,
            dp.image_url,

        p.name,
        p.brand,
        p.description,
        p.unit,
        p.pack_size,
        p.gst_rate,

        COALESCE(i.physical_quantity, 0)
          AS physical_quantity,

        COALESCE(i.reserved_quantity, 0)
          AS reserved_quantity,

        COALESCE(i.in_transit_quantity, 0)
          AS in_transit_quantity,

        GREATEST(
          COALESCE(i.physical_quantity, 0)
          - COALESCE(i.reserved_quantity, 0),
          0
        ) AS available_quantity

      FROM dealer_shopkeepers ds

      JOIN dealers d
        ON d.id = ds.dealer_id

      JOIN dealer_products dp
        ON dp.dealer_id = ds.dealer_id

      JOIN products p
        ON p.id = dp.product_id

      LEFT JOIN inventory i
        ON i.dealer_product_id = dp.id

      WHERE ds.shop_id = $1
        AND ds.status = 'ACTIVE'
        AND d.verification_status = 'VERIFIED'
        AND dp.status = 'ACTIVE'
        AND p.status = 'ACTIVE'

      ORDER BY
        p.name ASC,
        dp.selling_price ASC,
        d.business_name ASC
      `,
      [shopId]
    );

    return res.status(200).json({
      count: result.rows.length,
      shopkeeper_products: result.rows
    });

  } catch (error) {
    console.error("Get my shopkeeper products error:", error);

    return res.status(500).json({
      message: "Failed to fetch shopkeeper products"
    });
  }
};
module.exports = {
    getDealerProducts,
    getMyDealerProducts,
    getDealerProductById,
    getShopkeeperProducts,
    createDealerProduct,
    updateDealerProduct,
    deleteDealerProduct,
    getMyShopkeeperProducts

};