const pool = require("../config/db");
// Get the shop belonging to the authenticated user.
const getShopIdForUser = async (userId) => {
  const result = await pool.query(
    `
    SELECT id
    FROM shops
    WHERE owner_user_id = $1
    LIMIT 1
    `,
    [userId]
  );

  return result.rows[0]?.id || null;
};
const MAX_CART_VALUE = 5000;

// ======================================================
// GET ACTIVE SHOP FOR AUTHENTICATED USER
// ======================================================

const getActiveShopId = async (client, userId) => {
  const result = await client.query(
    `
    SELECT id
    FROM shops
    WHERE owner_user_id = $1
      AND status = 'ACTIVE'
    LIMIT 1
    `,
    [userId]
  );

  return result.rows[0]?.id || null;
};

// ======================================================
// ADD PRODUCT TO CART
// POST /api/cart/items
// ======================================================

const addToCart = async (req, res) => {
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    const { dealerProductId, quantity } = req.body;

    // Validate authentication
    if (!req.user?.userId) {
      return res.status(401).json({
        message: "Authentication required"
      });
    }

    // Validate input
    if (!dealerProductId || quantity === undefined) {
      return res.status(400).json({
        message: "dealerProductId and quantity are required"
      });
    }

    const requestedQuantity = Number(quantity);

    if (
      !Number.isInteger(requestedQuantity) ||
      requestedQuantity <= 0
    ) {
      return res.status(400).json({
        message: "Quantity must be a positive integer"
      });
    }

    await client.query("BEGIN");
    transactionStarted = true;

    // Get the authenticated user's shop
    const shopId = await getActiveShopId(
      client,
      req.user.userId
    );

    if (!shopId) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(404).json({
        message: "No active shop is associated with this account"
      });
    }

    // Verify dealer product
    const dealerProductResult = await client.query(
      `
      SELECT
        id,
        dealer_id,
        product_id,
        selling_price,
        status
      FROM dealer_products
      WHERE id = $1
        AND status = 'ACTIVE'
      `,
      [dealerProductId]
    );

    if (dealerProductResult.rows.length === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(404).json({
        message: "Dealer product not found or inactive"
      });
    }

    const dealerProduct = dealerProductResult.rows[0];

    // Lock and check inventory
    const inventoryResult = await client.query(
      `
      SELECT
        id,
        physical_quantity,
        reserved_quantity,
        in_transit_quantity,
        GREATEST(
          physical_quantity - reserved_quantity,
          0
        ) AS available_quantity
      FROM inventory
      WHERE dealer_product_id = $1
      FOR UPDATE
      `,
      [dealerProductId]
    );

    if (inventoryResult.rows.length === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(404).json({
        message: "Inventory record not found for this dealer product"
      });
    }

    const availableQuantity = Number(
      inventoryResult.rows[0].available_quantity
    );

    // Find or create active cart
    let cartResult = await client.query(
      `
      SELECT id
      FROM carts
      WHERE shop_id = $1
        AND status = 'ACTIVE'
      LIMIT 1
      `,
      [shopId]
    );

    let cartId;

    if (cartResult.rows.length === 0) {
      const newCartResult = await client.query(
        `
        INSERT INTO carts (
          shop_id,
          status
        )
        VALUES ($1, 'ACTIVE')
        RETURNING id
        `,
        [shopId]
      );

      cartId = newCartResult.rows[0].id;
    } else {
      cartId = cartResult.rows[0].id;
    }

    // Find existing item
    const existingItemResult = await client.query(
      `
      SELECT
        id,
        quantity
      FROM cart_items
      WHERE cart_id = $1
        AND dealer_product_id = $2
      FOR UPDATE
      `,
      [cartId, dealerProductId]
    );

    let cartItem;
    let newQuantity;

    if (existingItemResult.rows.length > 0) {
      const existingItem = existingItemResult.rows[0];

      newQuantity =
        Number(existingItem.quantity) + requestedQuantity;

      if (newQuantity > availableQuantity) {
        await client.query("ROLLBACK");
        transactionStarted = false;

        return res.status(400).json({
          message: `Only ${availableQuantity} units are available. You already have ${existingItem.quantity} units in your cart.`
        });
      }

      const updatedItemResult = await client.query(
        `
        UPDATE cart_items
        SET
          quantity = $1,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $2
        RETURNING *
        `,
        [newQuantity, existingItem.id]
      );

      cartItem = updatedItemResult.rows[0];
    } else {
      newQuantity = requestedQuantity;

      if (newQuantity > availableQuantity) {
        await client.query("ROLLBACK");
        transactionStarted = false;

        return res.status(400).json({
          message: `Only ${availableQuantity} units are available`
        });
      }

      const newItemResult = await client.query(
        `
        INSERT INTO cart_items (
          cart_id,
          dealer_product_id,
          quantity
        )
        VALUES ($1, $2, $3)
        RETURNING *
        `,
        [cartId, dealerProductId, newQuantity]
      );

      cartItem = newItemResult.rows[0];
    }

    // Check maximum cart value before committing
    const cartTotalResult = await client.query(
      `
      SELECT COALESCE(
        SUM(ci.quantity * dp.selling_price),
        0
      ) AS cart_total
      FROM cart_items ci
      JOIN dealer_products dp
        ON dp.id = ci.dealer_product_id
      WHERE ci.cart_id = $1
      `,
      [cartId]
    );

    const cartTotal = Number(
      cartTotalResult.rows[0].cart_total
    );

    if (cartTotal > MAX_CART_VALUE) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: "Cart total cannot exceed ₹5,000",
        cartTotal,
        maximumCartValue: MAX_CART_VALUE
      });
    }

    await client.query("COMMIT");
    transactionStarted = false;

    return res.status(200).json({
      message: "Product added to cart successfully",
      cartId,
      cartItem,
      cartTotal
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK");
    }

    console.error("Add to Cart Error:", error);

    return res.status(500).json({
      message: "Internal server error"
    });
  } finally {
    client.release();
  }
};

// ======================================================
// GET ACTIVE CART
// GET /api/cart/me
// ======================================================

const getCart = async (req, res) => {
  const client = await pool.connect();

  try {
    if (!req.user?.userId) {
      return res.status(401).json({
        message: "Authentication required"
      });
    }

    // Resolve the shop from the logged-in user
    const shopId = await getActiveShopId(
      client,
      req.user.userId
    );

    if (!shopId) {
      return res.status(200).json({
        message: "No active shop is associated with this account",
        cart: null,
        items: [],
        cartTotal: 0
      });
    }

    const result = await client.query(
      `
      SELECT
        c.id AS cart_id,
        c.shop_id,

        ci.id AS cart_item_id,
        ci.dealer_product_id,
        ci.quantity,

        dp.dealer_id,
        dp.product_id,
        dp.selling_price,
        dp.status AS product_status,

        p.name AS product_name,
        COALESCE(p.gst_rate, 0) AS gst_rate,

        (
          ci.quantity * dp.selling_price
        ) AS item_total

      FROM carts c

      LEFT JOIN cart_items ci
        ON ci.cart_id = c.id

      LEFT JOIN dealer_products dp
        ON dp.id = ci.dealer_product_id

      LEFT JOIN products p
        ON p.id = dp.product_id

      WHERE c.shop_id = $1
        AND c.status = 'ACTIVE'

      ORDER BY ci.created_at ASC
      `,
      [shopId]
    );

    if (result.rows.length === 0) {
      return res.status(200).json({
        message: "Cart is empty",
        cart: null,
        items: [],
        cartTotal: 0
      });
    }

    const rows = result.rows;

    const items = rows
      .filter((row) => row.cart_item_id !== null)
      .map((row) => {
        const quantity = Number(row.quantity);
        const sellingPrice = Number(row.selling_price);
        const gstRate = Number(row.gst_rate || 0);

        const itemTotal = Number(
          (quantity * sellingPrice).toFixed(2)
        );

        const taxAmount = Number(
          (itemTotal * gstRate / 100).toFixed(2)
        );

        const itemTotalWithTax = Number(
          (itemTotal + taxAmount).toFixed(2)
        );

        return {
          cartItemId: row.cart_item_id,
          dealerProductId: row.dealer_product_id,
          dealerId: row.dealer_id,
          productId: row.product_id,
          productName: row.product_name,
          quantity,
          sellingPrice,
          gstRate,
          itemTotal,
          taxAmount,
          itemTotalWithTax,
          status: row.product_status
        };
      });

    const subtotal = Number(
      items.reduce((total, item) => total + item.itemTotal, 0).toFixed(2)
    );

    const taxTotal = Number(
      items.reduce((total, item) => total + item.taxAmount, 0).toFixed(2)
    );

    const grandTotal = Number(
      (subtotal + taxTotal).toFixed(2)
    );

    const cartTotal = subtotal;

    return res.status(200).json({
      message: "Cart fetched successfully",
      cart: {
        cartId: rows[0].cart_id,
        shopId: rows[0].shop_id
      },
      items,
      cartTotal,
      subtotal,
      taxTotal,
      grandTotal
    });
  } catch (error) {
    console.error("Get Cart Error:", error);

    return res.status(500).json({
      message: "Internal server error"
    });
  } finally {
    client.release();
  }
};

// ======================================================
// UPDATE CART ITEM QUANTITY
// PUT /api/cart/items/:cartItemId
// ======================================================

const updateCartItem = async (req, res) => {
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    const { cartItemId } = req.params;
    const { quantity } = req.body;

    if (!req.user?.userId) {
      return res.status(401).json({
        message: "Authentication required"
      });
    }

    if (!cartItemId || quantity === undefined) {
      return res.status(400).json({
        message: "cartItemId and quantity are required"
      });
    }

    const requestedQuantity = Number(quantity);

    if (
      !Number.isInteger(requestedQuantity) ||
      requestedQuantity <= 0
    ) {
      return res.status(400).json({
        message: "Quantity must be a positive integer"
      });
    }

    await client.query("BEGIN");
    transactionStarted = true;

    const shopId = await getActiveShopId(
      client,
      req.user.userId
    );

    if (!shopId) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(404).json({
        message: "No active shop is associated with this account"
      });
    }

    // Ensure this item belongs to the authenticated user's shop
    const cartItemResult = await client.query(
      `
      SELECT
        ci.id,
        ci.cart_id,
        ci.dealer_product_id,
        ci.quantity
      FROM cart_items ci
      JOIN carts c
        ON c.id = ci.cart_id
      WHERE ci.id = $1
        AND c.shop_id = $2
        AND c.status = 'ACTIVE'
      FOR UPDATE OF ci
      `,
      [cartItemId, shopId]
    );

    if (cartItemResult.rows.length === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(404).json({
        message: "Cart item not found"
      });
    }

    const cartItem = cartItemResult.rows[0];

    const productResult = await client.query(
      `
      SELECT
        id,
        selling_price,
        status
      FROM dealer_products
      WHERE id = $1
      `,
      [cartItem.dealer_product_id]
    );

    if (
      productResult.rows.length === 0 ||
      productResult.rows[0].status !== "ACTIVE"
    ) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: "Dealer product not found or inactive"
      });
    }

    const dealerProduct = productResult.rows[0];

    const inventoryResult = await client.query(
      `
      SELECT
        GREATEST(
          physical_quantity - reserved_quantity,
          0
        ) AS available_quantity
      FROM inventory
      WHERE dealer_product_id = $1
      FOR UPDATE
      `,
      [cartItem.dealer_product_id]
    );

    if (inventoryResult.rows.length === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(404).json({
        message: "Inventory record not found"
      });
    }

    const availableQuantity = Number(
      inventoryResult.rows[0].available_quantity
    );

    if (requestedQuantity > availableQuantity) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: `Only ${availableQuantity} units are available`
      });
    }

    // Calculate the new cart total, excluding the current quantity
    const totalResult = await client.query(
      `
      SELECT COALESCE(
        SUM(ci.quantity * dp.selling_price),
        0
      ) AS cart_total
      FROM cart_items ci
      JOIN dealer_products dp
        ON dp.id = ci.dealer_product_id
      WHERE ci.cart_id = $1
        AND ci.id <> $2
      `,
      [cartItem.cart_id, cartItemId]
    );

    const existingCartTotal = Number(
      totalResult.rows[0].cart_total
    );

    const newItemTotal =
      requestedQuantity * Number(dealerProduct.selling_price);

    const newCartTotal =
      existingCartTotal + newItemTotal;

    if (newCartTotal > MAX_CART_VALUE) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: "Cart total cannot exceed ₹5,000",
        currentCartTotal: existingCartTotal,
        requestedCartTotal: newCartTotal,
        maximumCartValue: MAX_CART_VALUE
      });
    }

    const updateResult = await client.query(
      `
      UPDATE cart_items
      SET
        quantity = $1,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING *
      `,
      [requestedQuantity, cartItemId]
    );

    await client.query("COMMIT");
    transactionStarted = false;

    return res.status(200).json({
      message: "Cart item quantity updated successfully",
      cartItem: updateResult.rows[0],
      cartTotal: newCartTotal
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK");
    }

    console.error("Update Cart Item Error:", error);

    return res.status(500).json({
      message: "Internal server error"
    });
  } finally {
    client.release();
  }
};

// ======================================================
// REMOVE CART ITEM
// DELETE /api/cart/items/:cartItemId
// ======================================================

const removeCartItem = async (req, res) => {
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    const { cartItemId } = req.params;

    if (!req.user?.userId) {
      return res.status(401).json({
        message: "Authentication required"
      });
    }

    if (!cartItemId) {
      return res.status(400).json({
        message: "cartItemId is required"
      });
    }

    await client.query("BEGIN");
    transactionStarted = true;

    const shopId = await getActiveShopId(
      client,
      req.user.userId
    );

    if (!shopId) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(404).json({
        message: "No active shop is associated with this account"
      });
    }

    // Only allow removal from the authenticated user's active cart
    const cartItemResult = await client.query(
      `
      SELECT
        ci.id,
        ci.cart_id
      FROM cart_items ci
      JOIN carts c
        ON c.id = ci.cart_id
      WHERE ci.id = $1
        AND c.shop_id = $2
        AND c.status = 'ACTIVE'
      FOR UPDATE OF ci
      `,
      [cartItemId, shopId]
    );

    if (cartItemResult.rows.length === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(404).json({
        message: "Cart item not found"
      });
    }

    const deleteResult = await client.query(
      `
      DELETE FROM cart_items
      WHERE id = $1
      RETURNING *
      `,
      [cartItemId]
    );

    await client.query("COMMIT");
    transactionStarted = false;

    return res.status(200).json({
      message: "Cart item removed successfully",
      removedItem: deleteResult.rows[0]
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK");
    }

    console.error("Remove Cart Item Error:", error);

    return res.status(500).json({
      message: "Internal server error"
    });
  } finally {
    client.release();
  }
};

// ======================================================
// EXPORT CONTROLLERS
// ======================================================

module.exports = {
  addToCart,
  getCart,
  updateCartItem,
  removeCartItem
};