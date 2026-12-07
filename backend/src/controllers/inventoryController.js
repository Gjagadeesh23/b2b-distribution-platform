const pool = require("../config/db");

// Get inventory for a distributor
const getDealerInventory = async (req, res) => {
  try {
    // Identify the logged-in user from the JWT
    const userId = req.user.userId;

    // Find the dealer account belonging to this user
    const dealerResult = await pool.query(
      `
      SELECT id
      FROM dealers
      WHERE owner_user_id = $1
      LIMIT 1
      `,
      [userId]
    );

    if (dealerResult.rows.length === 0) {
      return res.status(404).json({
        message: "Dealer account not found for this user",
      });
    }

    const dealerId = dealerResult.rows[0].id;

    // Fetch inventory belonging only to this dealer
    const result = await pool.query(
  `
  SELECT
    dp.id AS dealer_product_id,
    dp.dealer_id,
    p.name AS product_name,
    p.brand,
    p.unit,
    dp.selling_price,
    dp.image_url,
    COALESCE(i.target_stock_level, 0) AS target_stock_level,

    (SELECT COALESCE(SUM(di.dispatched_quantity-di.received_quantity),0)
      FROM delivery_dispatch_items di JOIN delivery_dispatches dd ON dd.id=di.dispatch_id
      JOIN order_items oi ON oi.id=di.order_item_id WHERE oi.dealer_product_id=dp.id AND dd.confirmed_at IS NULL) AS outbound_quantity,
    COALESCE(i.physical_quantity, 0) AS physical_quantity,
    COALESCE(i.reserved_quantity, 0) AS reserved_quantity,
    COALESCE(i.in_transit_quantity, 0) AS in_transit_quantity,

    GREATEST(
      COALESCE(i.physical_quantity, 0) -
      COALESCE(i.reserved_quantity, 0),
      0
    ) AS available_quantity,

    COALESCE(i.low_stock_threshold, 10) AS low_stock_threshold,

    CASE
      WHEN GREATEST(
        COALESCE(i.physical_quantity, 0) -
        COALESCE(i.reserved_quantity, 0),
        0
      ) = 0 THEN 'OUT OF STOCK'

      WHEN GREATEST(
        COALESCE(i.physical_quantity, 0) -
        COALESCE(i.reserved_quantity, 0),
        0
      ) <= COALESCE(i.low_stock_threshold, 10)
      THEN 'LOW STOCK'

      ELSE 'IN STOCK'
    END AS stock_status,

    i.updated_at

  FROM dealer_products dp

  INNER JOIN products p
    ON p.id = dp.product_id

  LEFT JOIN inventory i
    ON i.dealer_product_id = dp.id

  WHERE dp.dealer_id = $1
    AND dp.status = 'ACTIVE'
    AND p.status = 'ACTIVE'

  ORDER BY p.name ASC
  `,
  [dealerId]
);

    return res.status(200).json({
      dealer_id: dealerId,
      count: result.rows.length,
      inventory: result.rows,
    });

  } catch (error) {
    console.error("Get dealer inventory error:", error);

    return res.status(500).json({
      message: "Failed to fetch inventory",
    });
  }
};

// Add newly received stock to inventory
const { recordStockReceipt: addInventoryStock } = require("./stockReceiptController");

// Update the low-stock threshold for a dealer's product
const updateLowStockThreshold = async (req, res) => {
    const { dealerProductId } = req.params;
    const { threshold } = req.body;

    const parsedThreshold = Number(threshold);

    if (
        threshold === undefined ||
        threshold === null ||
        threshold === "" ||
        !Number.isFinite(parsedThreshold) ||
        parsedThreshold < 0
    ) {
        return res.status(400).json({
            message: "Threshold must be a valid number greater than or equal to zero"
        });
    }

    try {
        const result = await pool.query(
            `INSERT INTO inventory (dealer_product_id, low_stock_threshold)
             SELECT dp.id, $1 FROM dealer_products dp JOIN dealers d ON d.id=dp.dealer_id
             WHERE dp.id=$2 AND d.owner_user_id=$3 AND dp.status='ACTIVE'
             ON CONFLICT (dealer_product_id) DO UPDATE SET low_stock_threshold=EXCLUDED.low_stock_threshold,updated_at=NOW()
             RETURNING dealer_product_id, low_stock_threshold,
             GREATEST(physical_quantity-reserved_quantity,0) AS available_quantity`,
            [parsedThreshold,dealerProductId,req.user.userId]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({
                message: "Inventory record not found, or you do not have permission to update it"
            });
        }

        return res.status(200).json({
            message: "Low-stock threshold updated successfully",
            inventory: result.rows[0]
        });

    } catch (error) {
        console.error("Update low-stock threshold error:", error);

        return res.status(500).json({
            message: "Failed to update low-stock threshold"
        });
    }
};
// Update the target stock level for a dealer product
const updateTargetStockLevel = async (req, res) => {
    const { dealerProductId, targetStockLevel } = req.body;

    const parsedTarget = Number(targetStockLevel);

    if (
        !dealerProductId ||
        targetStockLevel === undefined ||
        targetStockLevel === null ||
        targetStockLevel === "" ||
        !Number.isFinite(parsedTarget) ||
        parsedTarget < 0
    ) {
        return res.status(400).json({
            message: "A valid dealer product ID and target stock level greater than or equal to zero are required"
        });
    }

    try {
        // Verify that this product belongs to the logged-in dealer
        const productResult = await pool.query(
            `
            SELECT dp.id
            FROM dealer_products dp
            INNER JOIN dealers d
                ON d.id = dp.dealer_id
            WHERE dp.id = $1
              AND d.owner_user_id = $2
              AND dp.status = 'ACTIVE'
            `,
            [dealerProductId, req.user.userId]
        );

        if (productResult.rowCount === 0) {
            return res.status(404).json({
                message: "Product not found or you do not have permission to update it"
            });
        }

        // Save the target stock level in PostgreSQL
        const result = await pool.query(
            `
            INSERT INTO inventory (
                dealer_product_id,
                physical_quantity,
                reserved_quantity,
                in_transit_quantity,
                target_stock_level,
                updated_at
            )
            VALUES ($1, 0, 0, 0, $2, CURRENT_TIMESTAMP)

            ON CONFLICT (dealer_product_id)
            DO UPDATE SET
                target_stock_level = EXCLUDED.target_stock_level,
                updated_at = CURRENT_TIMESTAMP

            RETURNING
                dealer_product_id,
                target_stock_level,
                physical_quantity,
                reserved_quantity,
                low_stock_threshold,
                GREATEST(
                    physical_quantity - reserved_quantity,
                    0
                ) AS available_quantity
            `,
            [dealerProductId, parsedTarget]
        );

        const inventory = result.rows[0];
        const availableQuantity = Number(inventory.available_quantity);


        return res.status(200).json({
            message: "Target stock level updated successfully",
            inventory: {
                ...inventory,
                stock_status:
                    availableQuantity === 0
                        ? "OUT OF STOCK"
                        : availableQuantity <= Number(inventory.low_stock_threshold)
                            ? "LOW STOCK"
                            : "IN STOCK"
            }
        });

    } catch (error) {
        console.error("Update target stock level error:", error);

        return res.status(500).json({
            message: "Failed to update target stock level"
        });
    }
};

module.exports = {
    getDealerInventory,
    addInventoryStock,
    updateLowStockThreshold,
    updateTargetStockLevel


};