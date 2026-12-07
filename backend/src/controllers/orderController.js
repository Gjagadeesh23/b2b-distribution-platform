const { checkAvailableCredit } = require("../services/creditApproval");
const pool = require("../config/db");
const { isValidUUID } = require("../utils/validation");

const {
  assignDelivery: dedicatedAssignDelivery,
  startDelivery: dedicatedStartDelivery,
  deliveryAttempt: dedicatedDeliveryAttempt,
  verifyDeliveryOTP: dedicatedVerifyDeliveryOTP,
  resendDeliveryOTP: dedicatedResendDeliveryOTP
} = require("./deliveryController");

// ============================================================
// PLACE ORDER
// ============================================================

const placeOrder = async (req, res) => {
  const client = await pool.connect();

  try {
    const { shopId } = req.params;
    const { paymentMethod } = req.body;

    // --------------------------------------------------------
    // 1. Validate shop ID
    // --------------------------------------------------------

    if (!shopId) {
      return res.status(400).json({
        message: "shopId is required"
      });
    }
    // --------------------------------------------------------
    // Verify authenticated shopkeeper owns this shop
    // --------------------------------------------------------

    const userId = req.user?.userId || req.user?.id;

    if (!userId || !isValidUUID(userId)) {
      return res.status(401).json({
        message: "Valid authenticated user ID is required"
      });
    }

    if (!isValidUUID(shopId)) {
      return res.status(400).json({
        message: "Invalid shopId"
      });
    }

    const shopOwnershipResult = await client.query(
      `
        SELECT id
        FROM shops
        WHERE id = $1
          AND owner_user_id = $2
          AND status = 'ACTIVE'
        LIMIT 1
      `,
      [shopId, userId]
    );

    if (shopOwnershipResult.rows.length === 0) {
      return res.status(403).json({
        message: "You are not authorized to place orders for this shop."
      });
    }

    // --------------------------------------------------------
    // Validate payment method
    // --------------------------------------------------------

    if (!["UPI", "CREDIT"].includes(paymentMethod)) {
      return res.status(400).json({
        message: "paymentMethod must be either UPI or CREDIT"
      });
    }

    await client.query("BEGIN");

    // --------------------------------------------------------
    // 2. Get active cart
    // --------------------------------------------------------

    const cartResult = await client.query(
      `
      SELECT
        id,
        shop_id,
        status
      FROM carts
      WHERE shop_id = $1
        AND status = 'ACTIVE'
      FOR UPDATE
      `,
      [shopId]
    );

    if (cartResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Active cart not found"
      });
    }

    const cart = cartResult.rows[0];

    // --------------------------------------------------------
    // 3. Get cart items
    // --------------------------------------------------------

    const cartItemsResult = await client.query(
      `
      SELECT
        ci.id AS cart_item_id,
        ci.dealer_product_id,
        ci.quantity,

        dp.dealer_id,
        dp.product_id,
        dp.selling_price,

        p.name AS product_name,
        p.brand,
        p.unit,
        p.pack_size,
        p.gst_rate

      FROM cart_items ci

      INNER JOIN dealer_products dp
        ON dp.id = ci.dealer_product_id

      INNER JOIN products p
        ON p.id = dp.product_id

      WHERE ci.cart_id = $1

      ORDER BY dp.dealer_id, ci.id
      `,
      [cart.id]
    );

    // --------------------------------------------------------
    // 4. Check cart
    // --------------------------------------------------------

    if (cartItemsResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "Cart is empty"
      });
    }

    const cartItems = cartItemsResult.rows;

    // --------------------------------------------------------
    // 5. Group cart items by dealer
    // --------------------------------------------------------

    const dealerGroups = {};

    for (const item of cartItems) {
      if (!dealerGroups[item.dealer_id]) {
        dealerGroups[item.dealer_id] = [];
      }

      dealerGroups[item.dealer_id].push(item);
    }

    const createdOrders = [];

    // ========================================================
    // 6. CREATE ONE ORDER PER DEALER
    // ========================================================

    for (const dealerId of Object.keys(dealerGroups)) {
      const dealerItems = dealerGroups[dealerId];

      let subtotal = 0;
      let totalDiscountAmount = 0;
      let totalTaxAmount = 0;

      // ------------------------------------------------------
      // 6A. Validate inventory
      // ------------------------------------------------------

      for (const item of dealerItems) {
        const inventoryResult = await client.query(
          `
          SELECT
            id,
            physical_quantity,
            reserved_quantity,
            in_transit_quantity,

            (
              physical_quantity - reserved_quantity
            ) AS available_quantity

          FROM inventory

          WHERE dealer_product_id = $1

          FOR UPDATE
          `,
          [item.dealer_product_id]
        );

        if (inventoryResult.rows.length === 0) {
          await client.query("ROLLBACK");

          return res.status(404).json({
            message:
              `Inventory record not found for dealer product ${item.dealer_product_id}`
          });
        }

        const inventory = inventoryResult.rows[0];

        const availableQuantity =
          Number(inventory.available_quantity);

        const requestedQuantity =
          Number(item.quantity);

        // ----------------------------------------------------
        // Validate quantity
        // ----------------------------------------------------

        if (
          !Number.isFinite(requestedQuantity) ||
          requestedQuantity <= 0
        ) {
          await client.query("ROLLBACK");

          return res.status(400).json({
            message:
              `Invalid quantity for dealer product ${item.dealer_product_id}`
          });
        }

        // ----------------------------------------------------
        // Check stock
        // ----------------------------------------------------

        if (requestedQuantity > availableQuantity) {
          await client.query("ROLLBACK");

          return res.status(400).json({
            message:
              `Insufficient stock for dealer product ${item.dealer_product_id}. ` +
              `Requested: ${requestedQuantity}, ` +
              `Available: ${availableQuantity}.`
          });
        }

        // ----------------------------------------------------
        // Calculate price
        // ----------------------------------------------------

        const sellingPrice =
          Number(item.selling_price);

        if (
          !Number.isFinite(sellingPrice) ||
          sellingPrice < 0
        ) {
          await client.query("ROLLBACK");

          return res.status(400).json({
            message:
              `Invalid selling price for dealer product ${item.dealer_product_id}`
          });
        }

        const gstRate =
          Number(item.gst_rate || 0);

       const itemSubtotal =
  sellingPrice * requestedQuantity;

// ----------------------------------------------------
// Check applicable offer
// ----------------------------------------------------

const offerResult = await client.query(
  `
  SELECT
    id,
    offer_type,
    minimum_quantity,
    discount_percentage,
    discount_amount
  FROM offers
  WHERE dealer_product_id = $1
    AND status = 'ACTIVE'
    AND minimum_quantity <= $2
    AND start_at <= CURRENT_TIMESTAMP
    AND (
      end_at IS NULL
      OR end_at >= CURRENT_TIMESTAMP
    )
  ORDER BY
    CASE
      WHEN offer_type = 'PERCENTAGE'
        THEN $3 * discount_percentage / 100
      WHEN offer_type = 'FLAT_AMOUNT'
        THEN discount_amount
      ELSE 0
    END DESC
  LIMIT 1
  `,
  [
    item.dealer_product_id,
    requestedQuantity,
    itemSubtotal
  ]
);

let discountAmount = 0;

if (offerResult.rows.length > 0) {

  const offer = offerResult.rows[0];

  if (offer.offer_type === "PERCENTAGE") {

    discountAmount =
      itemSubtotal *
      Number(offer.discount_percentage) /
      100;

  } else if (offer.offer_type === "FLAT_AMOUNT") {

    discountAmount =
      Number(offer.discount_amount);
  }

  // Discount cannot exceed item subtotal
  discountAmount =
    Math.min(discountAmount, itemSubtotal);


  item.discountAmount = discountAmount;

  // Store discount for order-item creation later
  item.applied_offer_id = offer.id;
}

const taxableAmount =
  itemSubtotal - discountAmount;

        const itemTaxAmount =
          taxableAmount * gstRate / 100;

        subtotal += itemSubtotal;
        totalDiscountAmount += discountAmount;
        totalTaxAmount += itemTaxAmount;
      }

      // ------------------------------------------------------
      // 6B. Generate order number
      // ------------------------------------------------------

      const orderNumber =
        `ORD-${Date.now()}-${Math.floor(Math.random() * 100000)}`;

      const totalAmount =
        subtotal -
        totalDiscountAmount +
        totalTaxAmount;

      // ------------------------------------------------------
      // 6B. Validate available credit before creating the order
      // ------------------------------------------------------

      if (paymentMethod === "CREDIT") {
        const creditError = await checkAvailableCredit(client, dealerId, shopId, totalAmount);
        if (creditError) {
          await client.query("ROLLBACK");
          return res.status(400).json(creditError);
        }
      }

      // ------------------------------------------------------
      // 6C. Create order
      // ------------------------------------------------------

      const orderResult = await client.query(
        `
        INSERT INTO orders (
        order_number,
        shop_id,
        dealer_id,
        status,
        subtotal,
        discount_amount,
        tax_amount,
        total_amount,
        payment_method,
        payment_status
      )

      VALUES (
        $1,
        $2,
        $3,
        'PLACED',
        $4,
        $5,
        $6,
        $7,
        $8,
        $9
      )
        RETURNING *
        `,
        [
          orderNumber,
          shopId,
          dealerId,
          subtotal,
          totalDiscountAmount,
          totalTaxAmount,
          totalAmount,
          paymentMethod,
          paymentMethod === "CREDIT" ? "CREDIT" : "PENDING"
        ]
      );

      const order = orderResult.rows[0];

      const createdItems = [];

      // ======================================================
      // 7. CREATE ORDER ITEMS + RESERVE INVENTORY
      // ======================================================

      for (const item of dealerItems) {
        const requestedQuantity =
          Number(item.quantity);

        const sellingPrice =
          Number(item.selling_price);

        const gstRate =
          Number(item.gst_rate || 0);

        const itemSubtotal =
          sellingPrice * requestedQuantity;

        // Use the discount calculated during Step 1
        const discountAmount =
          Number(item.discountAmount || 0);

        const taxableAmount =
         itemSubtotal - discountAmount;

        const itemTaxAmount =
          taxableAmount * gstRate / 100;

        const lineTotal =
          taxableAmount + itemTaxAmount;

        // ----------------------------------------------------
        // 7A. Create order item
        // ----------------------------------------------------

        const orderItemResult = await client.query(
          `
          INSERT INTO order_items (
            order_id,
            dealer_product_id,
            product_name,
            brand,
            unit,
            pack_size,
            quantity,
            unit_price,
            discount_amount,
            gst_rate,
            tax_amount,
            line_total,
            status
          )

          VALUES (
            $1,
            $2,
            $3,
            $4,
            $5,
            $6,
            $7,
            $8,
            $9,
            $10,
            $11,
            $12,
            'PENDING'
          )

          RETURNING *
          `,
          [
            order.id,
            item.dealer_product_id,
            item.product_name,
            item.brand,
            item.unit,
            item.pack_size,
            requestedQuantity,
            sellingPrice,
            discountAmount,
            gstRate,
            itemTaxAmount,
            lineTotal
          ]
        );

        const orderItem =
          orderItemResult.rows[0];

        createdItems.push(orderItem);

        // ----------------------------------------------------
        // 7B. Reserve inventory
        // ----------------------------------------------------

        const inventoryUpdateResult =
          await client.query(
            `
            UPDATE inventory

            SET
              reserved_quantity =
                reserved_quantity + $1,

              updated_at = CURRENT_TIMESTAMP

            WHERE dealer_product_id = $2

            RETURNING id
            `,
            [
              requestedQuantity,
              item.dealer_product_id
            ]
          );

        if (
          inventoryUpdateResult.rows.length === 0
        ) {
          throw new Error(
            `Failed to reserve inventory for dealer product ${item.dealer_product_id}`
          );
        }

        const inventoryId =
          inventoryUpdateResult.rows[0].id;

        // ----------------------------------------------------
        // 7C. Create stock reservation
        // ----------------------------------------------------

        await client.query(
          `
          INSERT INTO stock_reservations (
            order_item_id,
            inventory_id,
            reserved_quantity,
            status,
            reserved_at,
            created_at,
            updated_at
          )

          VALUES (
            $1,
            $2,
            $3,
            'RESERVED',
            CURRENT_TIMESTAMP,
            CURRENT_TIMESTAMP,
            CURRENT_TIMESTAMP
          )
          `,
          [
            orderItem.id,
            inventoryId,
            requestedQuantity
          ]
        );
      }

      // ------------------------------------------------------
      // 8. Store created order
      // ------------------------------------------------------

      createdOrders.push({
        order,
        items: createdItems
      });
    }

    // ========================================================
    // 9. Clear cart
    // ========================================================

    await client.query(
      `
      DELETE FROM cart_items
      WHERE cart_id = $1
      `,
      [cart.id]
    );

    // ========================================================
    // 10. Commit
    // ========================================================

    await client.query("COMMIT");

    // ========================================================
    // 11. Response
    // ========================================================

    return res.status(201).json({
      message: "Order placed successfully",
      orders: createdOrders
    });

  } catch (error) {

    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error(
        "Rollback Error:",
        rollbackError
      );
    }

    console.error(
      "Place Order Error:",
      error
    );

    return res.status(500).json({
      message: "Internal server error",
      error: error.message
    });

  } finally {
    client.release();
  }
};

// ============================================================
// GET SHOP ORDERS
// ============================================================

const getShopOrders = async (req, res) => {
  try {
    const { shopId } = req.params;

    // --------------------------------------------------------
    // Validate shop ID
    // --------------------------------------------------------

    if (!isValidUUID(shopId)) {
      return res.status(400).json({
        message: "Invalid shopId"
      });
    }
    const userId = req.user?.userId;

    if (!userId || !isValidUUID(userId)) {
      return res.status(401).json({
        message: "Valid authenticated user ID is required"
      });
    }

    const ownershipResult = await pool.query(
      `
      SELECT id
      FROM shops
      WHERE id = $1
        AND owner_user_id = $2
      LIMIT 1
      `,
      [shopId, userId]
    );

    if (ownershipResult.rows.length === 0) {
      return res.status(403).json({
        message: "You are not authorized to access this shop's orders"
      });
    }

    // --------------------------------------------------------
    // Query parameters
    // --------------------------------------------------------

    const {
      status,
      search = "",
      page = 1,
      limit = 10
    } = req.query;

    // --------------------------------------------------------
    // Validate pagination
    // --------------------------------------------------------

    if (typeof search !== "string" || search.length > 100) {
      return res.status(400).json({ message: "Search must be at most 100 characters" });
    }
    const pageNumber = Number(page);
    const limitNumber = Number(limit);

    if (
      !Number.isInteger(pageNumber) ||
      pageNumber < 1
    ) {
      return res.status(400).json({
        message: "page must be a positive integer"
      });
    }

    if (
      !Number.isInteger(limitNumber) ||
      limitNumber < 1 ||
      limitNumber > 100
    ) {
      return res.status(400).json({
        message: "limit must be between 1 and 100"
      });
    }

    // --------------------------------------------------------
    // Validate status filter
    // --------------------------------------------------------

    const allowedStatuses = [
      "PLACED",
      "CONFIRMED",
      "DELIVERY_ASSIGNED",
      "OUT_FOR_DELIVERY",
      "DELIVERY_ATTEMPTED",
      "DELIVERED",
      "CANCELLED"
    ];

    if (
      status &&
      !allowedStatuses.includes(status)
    ) {
      return res.status(400).json({
        message: "Invalid order status",
        allowed_statuses: allowedStatuses
      });
    }

    // --------------------------------------------------------
    // Pagination
    // --------------------------------------------------------

    const offset =
      (pageNumber - 1) * limitNumber;

    // --------------------------------------------------------
    // Build query safely
    // --------------------------------------------------------

    const values = [shopId];

    let whereClause = `
      WHERE o.shop_id = $1
    `;

    if (status) {
      values.push(status);

      whereClause += `
        AND o.status = $${values.length}
      `;
    }

    if (search.trim()) {
      values.push('%' + search.trim() + '%');
      whereClause += ' AND o.order_number ILIKE $' + values.length;
    }
    const filterValues = [...values];
    const filterWhereClause = whereClause;
    values.push(limitNumber);
    const limitParameter = values.length;

    values.push(offset);
    const offsetParameter = values.length;

    // --------------------------------------------------------
    // Get orders
    // --------------------------------------------------------

    const result = await pool.query(
      `
      SELECT
        o.id,
        o.order_number,
        o.shop_id,
        o.dealer_id,

        o.status,

        o.subtotal,
        o.discount_amount,
        o.tax_amount,
        o.total_amount,

        o.payment_method,
        o.payment_status,

        o.placed_at,
        o.confirmed_at,
        o.completed_at,
        o.cancelled_at,

        o.created_at,
        o.updated_at,

        d.status AS delivery_status

      FROM orders o

      LEFT JOIN LATERAL (
        SELECT
          dl.status
        FROM deliveries dl
        WHERE dl.order_id = o.id
        ORDER BY dl.created_at DESC
        LIMIT 1
      ) d ON TRUE

      ${whereClause}

      ORDER BY o.created_at DESC

      LIMIT $${limitParameter}
      OFFSET $${offsetParameter}
      `,
      values
    );

    // --------------------------------------------------------
    // Get total count
    // --------------------------------------------------------

    const countValues = filterValues;
    const countWhereClause = filterWhereClause;

    const countResult = await pool.query(
      `
      SELECT COUNT(*) AS total
      FROM orders o
      ${countWhereClause}
      `,
      countValues
    );

    const totalOrders =
      Number(countResult.rows[0].total);

    const totalPages =
      Math.ceil(totalOrders / limitNumber);

    // --------------------------------------------------------
    // Response
    // --------------------------------------------------------

    const summaryResult = await pool.query(
      `SELECT COUNT(*)::int AS total_orders,
        COUNT(*) FILTER (WHERE status IN ('DELIVERY_ASSIGNED', 'OUT_FOR_DELIVERY', 'DELIVERY_ATTEMPTED'))::int AS on_the_way,
        COUNT(*) FILTER (WHERE status = 'DELIVERED')::int AS delivered,
        COALESCE(SUM(total_amount) FILTER (WHERE payment_method = 'UPI' AND payment_status <> 'PAID' AND status <> 'CANCELLED'), 0) AS outstanding_upi
       FROM orders WHERE shop_id = $1`, [shopId]
    );
    return res.status(200).json({
      summary: summaryResult.rows[0],
      message: "Shop orders retrieved successfully",

      pagination: {
        page: pageNumber,
        limit: limitNumber,
        total_orders: totalOrders,
        total_pages: totalPages
      },

      filters: {
        status: status || "ALL"
      },

      orders: result.rows
    });

  } catch (error) {

    console.error(
      "Get Shop Orders Error:",
      error
    );

    return res.status(500).json({
      message: "Internal server error",
      error: error.message
    });
  }
};

// ============================================================
// GET DEALER ORDERS
// ============================================================

// ============================================================
// GET DEALER ORDERS
// GET /api/orders/dealer
// ============================================================

const getDealerOrders = async (req, res) => {
  try {
    const userId = req.user?.userId || req.user?.id;

    if (!userId || !isValidUUID(userId)) {
      return res.status(401).json({
        message: "Valid authenticated user ID is required"
      });
    }

    const dealerResult = await pool.query(
      `
      SELECT id, business_name, verification_status
      FROM dealers
      WHERE owner_user_id = $1
      LIMIT 1
      `,
      [userId]
    );

    if (dealerResult.rows.length === 0) {
      return res.status(404).json({
        message: "Dealer account not found for this user"
      });
    }

    const dealer = dealerResult.rows[0];

    if (dealer.verification_status !== "VERIFIED") {
      return res.status(403).json({
        message: "Dealer account is not verified"
      });
    }

    const {
      status = "",
      paymentMethod = "",
      creditDecision = "",
      search = "",
      startDate = "",
      endDate = "",
      page = "1",
      limit = "10"
    } = req.query;

    const pageNumber = Number(page);
    const limitNumber = Number(limit);

    if (!Number.isInteger(pageNumber) || pageNumber < 1) {
      return res.status(400).json({
        message: "Invalid page number"
      });
    }

    if (
      !Number.isInteger(limitNumber) ||
      limitNumber < 1 ||
      limitNumber > 100
    ) {
      return res.status(400).json({
        message: "Limit must be between 1 and 100"
      });
    }

    const allowedStatuses = [
      "PLACED",
      "CONFIRMED",
      "DELIVERY_ASSIGNED",
      "OUT_FOR_DELIVERY",
      "DELIVERY_ATTEMPTED",
      "DELIVERED",
      "CANCELLED"
    ];

    if (status && !allowedStatuses.includes(status)) {
      return res.status(400).json({
        message: "Invalid order status",
        allowed_statuses: allowedStatuses
      });
    }

    const isValidDate = (value) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
      }

      const date = new Date(`${value}T00:00:00.000Z`);

      return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
      );
    };

    if (
      (startDate && !isValidDate(startDate)) ||
      (endDate && !isValidDate(endDate))
    ) {
      return res.status(400).json({
        message: "Dates must be valid and use YYYY-MM-DD format"
      });
    }

    if (startDate && endDate && startDate > endDate) {
      return res.status(400).json({
        message: "Start date cannot be after end date"
      });
    }

    if (typeof search !== "string" || search.length > 100) {
      return res.status(400).json({
        message: "Search must be a string of at most 100 characters"
      });
    }

    if (paymentMethod && !["UPI", "CREDIT"].includes(paymentMethod)) {
      return res.status(400).json({ message: "Invalid payment method" });
    }
    if (creditDecision && !["REQUESTED", "APPROVED", "DECLINED"].includes(creditDecision)) {
      return res.status(400).json({ message: "Invalid Pay later approval filter" });
    }
    if (creditDecision && paymentMethod === "UPI") {
      return res.status(400).json({ message: "Pay later approval filters require credit orders" });
    }
    const values = [dealer.id];

    const conditions = ["o.dealer_id = $1"];

    if (status) {
      values.push(status);
      conditions.push(`o.status = $${values.length}`);
    }

    if (paymentMethod || creditDecision) {
      values.push(creditDecision ? "CREDIT" : paymentMethod);
      conditions.push("o.payment_method = $" + values.length);
    }
    if (creditDecision === "REQUESTED") {
      conditions.push("o.status = 'PLACED' AND COALESCE(o.payment_status,'') <> 'CREDIT_DECLINED'");
    } else if (creditDecision === "APPROVED") {
      conditions.push("o.status NOT IN ('PLACED','CANCELLED') AND COALESCE(o.payment_status,'') <> 'CREDIT_DECLINED'");
    } else if (creditDecision === "DECLINED") {
      conditions.push("o.status = 'PLACED' AND o.payment_status = 'CREDIT_DECLINED'");
    }

    if (search.trim()) {
      values.push(`%${search.trim()}%`);

      conditions.push(`
        (
          o.order_number ILIKE $${values.length}
          OR s.shop_name ILIKE $${values.length}
        )
      `);
    }

    if (startDate) {
      values.push(startDate);
      conditions.push(
        `o.created_at >= $${values.length}::date`
      );
    }

    if (endDate) {
      values.push(endDate);
      conditions.push(
        `o.created_at < ($${values.length}::date + INTERVAL '1 day')`
      );
    }

    const whereClause = `WHERE ${conditions.join(" AND ")}`;

    const fromClause = `
      FROM orders o

      LEFT JOIN delivery_dispatches dd ON dd.order_id=o.id
      LEFT JOIN shops s
        ON s.id = o.shop_id

      LEFT JOIN LATERAL (
        SELECT
          dl.id,
          dl.status,
          dl.created_at
        FROM deliveries dl
        WHERE dl.order_id = o.id
        ORDER BY dl.created_at DESC
        LIMIT 1
      ) d ON TRUE
    `;

    const countResult = await pool.query(
      `
      SELECT COUNT(*) AS total
      ${fromClause}
      ${whereClause}
      `,
      values
    );

    const totalOrders = Number(countResult.rows[0].total);

    const offset = (pageNumber - 1) * limitNumber;

    const orderValues = [...values, limitNumber, offset];

    const limitParameter = values.length + 1;
    const offsetParameter = values.length + 2;

    const ordersResult = await pool.query(
      `
      SELECT
        o.id,
        o.order_number,
        o.shop_id,
        o.dealer_id,
        o.status,
        o.subtotal,
        o.discount_amount,
        o.tax_amount,
        o.total_amount,
        o.payment_method,
        o.payment_status,
        o.placed_at,
        o.confirmed_at,
        o.completed_at,
        o.cancelled_at,
        o.created_at,
        o.updated_at,

        s.shop_name,

        dd.id AS dispatch_id,
        dd.dispatched_at,
        dd.confirmed_at AS receipt_confirmed_at,
        (SELECT COUNT(*)::int FROM delivery_issues di WHERE di.dispatch_id=dd.id AND di.status<>'RESOLVED') AS open_delivery_issues,
        d.id AS delivery_id,
        d.status AS delivery_status,
        d.created_at AS delivery_created_at

      ${fromClause}

      ${whereClause}

      ORDER BY o.created_at DESC, o.id DESC

      LIMIT $${limitParameter}
      OFFSET $${offsetParameter}
      `,
      orderValues
    );

    return res.status(200).json({
      message: "Dealer orders retrieved successfully",

      dealer: {
        id: dealer.id,
        business_name: dealer.business_name
      },

      pagination: {
        page: pageNumber,
        limit: limitNumber,
        total_orders: totalOrders,
        total_pages: Math.ceil(totalOrders / limitNumber)
      },

      filters: {
        status: status || "ALL",
        search: search.trim(),
        startDate,
        endDate
      },

      orders: ordersResult.rows
    });

  } catch (error) {
    console.error("Get Dealer Orders Error:", error);

    return res.status(500).json({
      message: "Internal server error"
    });
  }
};

// ============================================================
// GET DEALER ORDER SUMMARY
// GET /api/orders/dealer/summary
// ============================================================

const getDealerOrderSummary = async (req, res) => {
  try {
    // 1. Identify authenticated dealer user.
    const userId = req.user?.userId || req.user?.id;

    if (!userId || !isValidUUID(userId)) {
      return res.status(401).json({
        message: "Valid authenticated user ID is required"
      });
    }

    const { start_date: startDate, end_date: endDate } = req.query;
    let chartRange = null;
    if (startDate !== undefined || endDate !== undefined) {
      const validDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
        && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
      if (!validDate(startDate) || !validDate(endDate)) {
        return res.status(400).json({ message: "Provide valid start_date and end_date in YYYY-MM-DD format" });
      }
      const days = (Date.parse(endDate) - Date.parse(startDate)) / 86400000 + 1;
      if (days < 1 || days > 366) {
        return res.status(400).json({ message: "Choose a date range between 1 and 366 days" });
      }
      chartRange = { startDate, endDate, bucket: days === 1 ? "hour" : "day" };
    }

    // 2. Find dealer account.
    const dealerResult = await pool.query(
      `
      SELECT
        id,
        business_name,
        verification_status
      FROM dealers
      WHERE owner_user_id = $1
      LIMIT 1
      `,
      [userId]
    );

    if (dealerResult.rows.length === 0) {
      return res.status(404).json({
        message: "Dealer account not found"
      });
    }

    const dealer = dealerResult.rows[0];

    if (dealer.verification_status !== "VERIFIED") {
      return res.status(403).json({
        message: "Dealer account is not verified"
      });
    }

    const dealerId = dealer.id;

    // 3. Calculate order statistics.
    const statisticsResult = await pool.query(
      `
      SELECT
        COUNT(*) AS total_orders,

        COUNT(*) FILTER (
          WHERE status = 'PLACED'
        ) AS new_orders,

        COUNT(*) FILTER (
          WHERE status = 'CONFIRMED'
        ) AS confirmed_orders,

        COUNT(*) FILTER (
          WHERE status = 'DELIVERY_ASSIGNED'
        ) AS assigned_orders,

        COUNT(*) FILTER (
          WHERE status = 'OUT_FOR_DELIVERY'
        ) AS out_for_delivery_orders,

        COUNT(*) FILTER (
          WHERE status = 'DELIVERY_ATTEMPTED'
        ) AS attempted_orders,

        COUNT(*) FILTER (
          WHERE status = 'DELIVERED'
        ) AS delivered_orders,

        COUNT(*) FILTER (
          WHERE status = 'CANCELLED'
        ) AS cancelled_orders,

        COALESCE(
          SUM(total_amount) FILTER (
            WHERE status != 'CANCELLED'
          ),
          0
        ) AS total_order_value

      FROM orders

      WHERE dealer_id = $1
      `,
      [dealerId]
    );

    const rawStats = statisticsResult.rows[0];

    // 4. Business performance analytics.
    const analyticsResult = await pool.query(
      `
      SELECT
        COALESCE(
          SUM(total_amount) FILTER (
            WHERE status != 'CANCELLED'
          ),
          0
        ) AS total_revenue,

        COALESCE(
          SUM(total_amount) FILTER (
            WHERE status = 'DELIVERED'
          ),
          0
        ) AS delivered_revenue,

        COALESCE(
          SUM(total_amount) FILTER (
            WHERE status NOT IN ('DELIVERED', 'CANCELLED')
          ),
          0
        ) AS pending_order_value

      FROM orders
      WHERE dealer_id = $1
      `,
      [dealerId]
    );

    const monthlySalesResult = chartRange ? await pool.query(
      `WITH buckets AS (
        SELECT generate_series(
          $2::date::timestamp,
          $3::date::timestamp + INTERVAL '1 day' - $4::interval,
          $4::interval
        ) AS bucket_start
      )
      SELECT TO_CHAR(b.bucket_start, $5) AS month,
        COUNT(o.id)::integer AS order_count,
        COALESCE(SUM(o.total_amount), 0) AS revenue
      FROM buckets b
      LEFT JOIN orders o ON o.dealer_id = $1
        AND o.created_at >= (b.bucket_start AT TIME ZONE 'Asia/Kolkata')
        AND o.created_at < ((b.bucket_start + $4::interval) AT TIME ZONE 'Asia/Kolkata')
        AND o.status != 'CANCELLED'
      GROUP BY b.bucket_start ORDER BY b.bucket_start`,
      [dealerId, chartRange.startDate, chartRange.endDate,
        chartRange.bucket === "hour" ? "1 hour" : "1 day",
        chartRange.bucket === "hour" ? "HH24:MI" : "DD Mon YYYY"]
    ) : await pool.query(
      `
      WITH months AS (
        SELECT generate_series(
          date_trunc('month', CURRENT_DATE) - INTERVAL '5 months',
          date_trunc('month', CURRENT_DATE),
          INTERVAL '1 month'
        ) AS month_start
      )

      SELECT
        TO_CHAR(m.month_start, 'Mon YYYY') AS month,

        COALESCE(COUNT(o.id), 0)::INTEGER AS order_count,

        COALESCE(SUM(o.total_amount), 0) AS revenue

      FROM months m

      LEFT JOIN orders o
        ON o.dealer_id = $1
        AND o.created_at >= m.month_start
        AND o.created_at < m.month_start + INTERVAL '1 month'
        AND o.status != 'CANCELLED'

      GROUP BY m.month_start

      ORDER BY m.month_start
      `,
      [dealerId]
    );

    const monthlySales = monthlySalesResult.rows.map((row) => ({
      month: row.month,
      order_count: Number(row.order_count),
      revenue: Number(row.revenue)
    }));

    const orderStatusResult = await pool.query(
      `
      SELECT
        status,
        COUNT(*)::INTEGER AS order_count

      FROM orders

      WHERE dealer_id = $1
        AND created_at >= (COALESCE($2::date::timestamp, date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata') - INTERVAL '5 months') AT TIME ZONE 'Asia/Kolkata')
        AND created_at < (COALESCE(($3::date + 1)::timestamp, date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata') + INTERVAL '1 month') AT TIME ZONE 'Asia/Kolkata')

      GROUP BY status

      ORDER BY order_count DESC
      `,
      [dealerId, chartRange?.startDate || null, chartRange?.endDate || null]
    );

    const orderStatusDistribution = orderStatusResult.rows.map(
      (row) => ({
        status: row.status,
        order_count: Number(row.order_count)
      })
    );

    // Top 5 shopkeepers by purchase value.
    const topShopkeepersResult = await pool.query(
      `
      SELECT
        s.id AS shop_id,
        s.shop_name,
        s.phone,

        COUNT(o.id)::INTEGER AS total_orders,

        COALESCE(
          SUM(o.total_amount) FILTER (
            WHERE o.status != 'CANCELLED'
          ),
          0
        ) AS total_purchase_value,

        COUNT(o.id) FILTER (
          WHERE o.status = 'DELIVERED'
        )::INTEGER AS delivered_orders

      FROM shops s

      INNER JOIN orders o
        ON o.shop_id = s.id

      WHERE o.dealer_id = $1

      GROUP BY
        s.id,
        s.shop_name,
        s.phone

      ORDER BY total_purchase_value DESC

      LIMIT 5
      `,
      [dealerId]
    );

    const topShopkeepers = topShopkeepersResult.rows.map((row) => ({
      shop_id: row.shop_id,
      shop_name: row.shop_name,
      phone: row.phone,
      total_orders: Number(row.total_orders),
      total_purchase_value: Number(row.total_purchase_value),
      delivered_orders: Number(row.delivered_orders)
    }));



    const rawAnalytics = analyticsResult.rows[0];

    const businessAnalytics = {
      total_revenue: Number(rawAnalytics.total_revenue),
      delivered_revenue: Number(rawAnalytics.delivered_revenue),
      pending_order_value: Number(rawAnalytics.pending_order_value)
    };

    // Convert PostgreSQL COUNT results into numbers.
    const statistics = {
      total_orders: Number(rawStats.total_orders),
      new_orders: Number(rawStats.new_orders),
      confirmed_orders: Number(rawStats.confirmed_orders),
      assigned_orders: Number(rawStats.assigned_orders),
      out_for_delivery_orders: Number(
        rawStats.out_for_delivery_orders
      ),
      attempted_orders: Number(rawStats.attempted_orders),
      delivered_orders: Number(rawStats.delivered_orders),
      cancelled_orders: Number(rawStats.cancelled_orders),
      total_order_value: Number(rawStats.total_order_value)
    };

    // 4. Fetch five most recent orders.
    const recentOrdersResult = await pool.query(
      `
      SELECT
        o.id,
        o.order_number,

        o.shop_id,
        s.shop_name,
        s.phone AS shop_phone,

        o.status,
        o.subtotal,
        o.discount_amount,
        o.tax_amount,
        o.total_amount,

        o.payment_method,
        o.payment_status,

        o.placed_at,
        o.created_at,

        d.id AS delivery_id,
        d.status AS delivery_status

      FROM orders o

      LEFT JOIN shops s
        ON s.id = o.shop_id

      LEFT JOIN LATERAL (
        SELECT
          dl.id,
          dl.status
        FROM deliveries dl
        WHERE dl.order_id = o.id
        ORDER BY dl.created_at DESC
        LIMIT 1
      ) d ON TRUE

      WHERE o.dealer_id = $1

      ORDER BY o.created_at DESC

      LIMIT 5
      `,
      [dealerId]
    );

    // 5. Return dashboard data.
    return res.status(200).json({
      message: "Dealer dashboard summary retrieved successfully",

      dealer: {
        id: dealer.id,
        business_name: dealer.business_name
      },

      statistics,

      business_analytics: businessAnalytics,

      monthly_sales: monthlySales,

      order_status_distribution: orderStatusDistribution,

      top_shopkeepers: topShopkeepers,

      recent_orders: recentOrdersResult.rows
    });

  } catch (error) {
    console.error(
      "Get Dealer Order Summary Error:",
      error
    );

    return res.status(500).json({
      message: "Unable to retrieve dealer dashboard summary",
      error: error.message
    });
  }
};


// ============================================================
// GET ORDER DETAILS
// ============================================================

const getOrderById = async (req, res) => {
  const client = await pool.connect();

  try {
    const { orderId } = req.params;

    // --------------------------------------------------------
    // Validate order ID
    // --------------------------------------------------------

    if (!orderId || !isValidUUID(orderId)) {
      return res.status(400).json({
        message: "Invalid orderId"
      });
    }

    // --------------------------------------------------------
    // Get order
    // --------------------------------------------------------

    const orderResult = await client.query(
      `
      SELECT
        id,
        order_number,
        shop_id,
        dealer_id,
        status,

        subtotal,
        discount_amount,
        tax_amount,
        total_amount,

        payment_method,
        payment_status,

        placed_at,
        confirmed_at,
        completed_at,
        cancelled_at,

        created_at,
        updated_at

      FROM orders

      WHERE id = $1
      `,
      [orderId]
    );

    if (orderResult.rows.length === 0) {
      return res.status(404).json({
        message: "Order not found"
      });
    }

    const order = orderResult.rows[0];

    // --------------------------------------------------------
    // Get order items
    // --------------------------------------------------------

    const itemsResult = await client.query(
      `
      SELECT
        id,
        order_id,
        dealer_product_id,

        product_name,
        brand,
        unit,
        pack_size,

        quantity,
        unit_price,
        discount_amount,
        gst_rate,
        tax_amount,
        line_total,

        status,

        created_at,
        updated_at

      FROM order_items

      WHERE order_id = $1

      ORDER BY created_at ASC
      `,
      [orderId]
    );

    // --------------------------------------------------------
    // Get latest delivery
    // --------------------------------------------------------

    const deliveryResult = await client.query(
      `
      SELECT
        id,
        order_id,
        helper_id,
        status,

        assigned_at,
        out_for_delivery_at,
        attempted_at,
        delivered_at,

        failed_at,
        failure_reason,

        created_at,
        updated_at

      FROM deliveries

      WHERE order_id = $1

      ORDER BY created_at DESC

      LIMIT 1
      `,
      [orderId]
    );

    const delivery =
      deliveryResult.rows.length > 0
        ? deliveryResult.rows[0]
        : null;

    // --------------------------------------------------------
    // Response
    // --------------------------------------------------------

    return res.status(200).json({
      message: "Order retrieved successfully",

      order: {
        ...order,

        items: itemsResult.rows,

        payment: {
          method: order.payment_method,
          status: order.payment_status
        },

        delivery
      }
    });

  } catch (error) {

    console.error(
      "Get Order Error:",
      error
    );

    return res.status(500).json({
      message: "Internal server error",
      error: error.message
    });

  } finally {
    client.release();
  }
};

// ============================================================
// CONFIRM ORDER - AUTHENTICATED DEALER ONLY
// ============================================================

const confirmOrder = async (req, res) => {
  const client = await pool.connect();

  try {
    const { orderId } = req.params;
    const userId = req.user?.userId || req.user?.id;

    if (!orderId || !isValidUUID(orderId)) {
      return res.status(400).json({
        message: "Valid orderId is required"
      });
    }

    if (!userId || !isValidUUID(userId)) {
      return res.status(401).json({
        message: "Valid authenticated user ID is required"
      });
    }

    await client.query("BEGIN");

    // Verify that this order belongs to the authenticated dealer.
    const orderResult = await client.query(
      `
      SELECT
        o.id,
        o.order_number,
        o.shop_id,
        o.dealer_id,
        o.status,
        o.subtotal,
        o.discount_amount,
        o.tax_amount,
        o.total_amount,
        o.payment_method,
        o.payment_status,
        o.placed_at,
        o.confirmed_at,
        o.completed_at,
        o.cancelled_at,
        o.created_at,
        o.updated_at,
        d.verification_status AS dealer_verification_status

      FROM orders o

      INNER JOIN dealers d
        ON d.id = o.dealer_id

      WHERE o.id = $1
        AND d.owner_user_id = $2

      FOR UPDATE OF o
      `,
      [orderId, userId]
    );

    if (orderResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Order not found"
      });
    }

    const order = orderResult.rows[0];

    if (order.dealer_verification_status !== "VERIFIED") {
      await client.query("ROLLBACK");

      return res.status(403).json({
        message: "Your dealer account is not verified"
      });
    }

    // Only PLACED orders can be confirmed.
    if (order.status !== "PLACED") {
      await client.query("ROLLBACK");

      return res.status(409).json({
        message: `Order cannot be confirmed because its current status is ${order.status}`,
        current_status: order.status
      });
    }

    if (order.payment_method === "CREDIT") {
      if (order.payment_status === "CREDIT_DECLINED") {
        await client.query("ROLLBACK");
        return res.status(409).json({ message: "Pay later was declined. The shopkeeper must switch to Pay now." });
      }
      const creditError = await checkAvailableCredit(client, order.dealer_id, order.shop_id, Number(order.total_amount), order.id);
      if (creditError) {
        await client.query("ROLLBACK");
        return res.status(400).json(creditError);
      }
    }

    // Confirm order.
    const updateResult = await client.query(
      `
      UPDATE orders
      SET
        status = 'CONFIRMED',
        confirmed_at = NOW(),
        updated_at = NOW()

      WHERE id = $1

      RETURNING
        id,
        order_number,
        shop_id,
        dealer_id,
        status,
        subtotal,
        discount_amount,
        tax_amount,
        total_amount,
        placed_at,
        confirmed_at,
        completed_at,
        cancelled_at,
        created_at,
        updated_at
      `,
      [orderId]
    );

    // Retrieve order items.
    const itemsResult = await client.query(
      `
      SELECT
        id,
        order_id,
        dealer_product_id,
        product_name,
        brand,
        unit,
        pack_size,
        quantity,
        unit_price,
        discount_amount,
        gst_rate,
        tax_amount,
        line_total,
        status,
        created_at,
        updated_at

      FROM order_items

      WHERE order_id = $1

      ORDER BY created_at ASC
      `,
      [orderId]
    );

    await client.query("COMMIT");

    return res.status(200).json({
      message: order.payment_method === "CREDIT" ? "Pay later approved. This order is ready for delivery." : "Order confirmed successfully",
      order: {
        ...updateResult.rows[0],
        items: itemsResult.rows
      }
    });

  } catch (error) {

    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error("Confirm Order Rollback Error:", rollbackError);
    }

    console.error("Confirm Order Error:", error);

    return res.status(500).json({
      message: "Internal server error"
    });

  } finally {
    client.release();
  }
};


// ============================================================
// CANCEL ORDER
// ============================================================
//
// Cancellation is allowed only while the order is still PLACED.
// The entire operation is transactional:
//
// 1. Lock the order.
// 2. Prevent cancellation after UPI payment has been completed.
// 3. Lock all RESERVED stock reservations.
// 4. Release reserved inventory.
// 5. Mark reservations as RELEASED.
// 6. Mark order items as CANCELLED.
// 7. Record RELEASE_RESERVATION inventory transactions.
// 8. Mark the order as CANCELLED.
//
// If any step fails, the whole transaction is rolled back.
// ============================================================

const cancelOrder = async (req, res) => {
  const client = await pool.connect();

  try {
    const { orderId } = req.params;

    const userId = req.user?.userId || req.user?.id;

    if (!userId || !isValidUUID(userId)) {
      return res.status(401).json({
        message: "Valid authenticated user ID is required"
      });
    }

    // --------------------------------------------------------
    // 1. Validate order ID
    // --------------------------------------------------------

    if (!orderId) {
      return res.status(400).json({
        message: "orderId is required"
      });
    }

    if (!isValidUUID(orderId)) {
      return res.status(400).json({
        message: "Invalid orderId"
      });
    }

    await client.query("BEGIN");

    // --------------------------------------------------------
    // 2. Lock the order
    // --------------------------------------------------------

    const orderResult = await client.query(
      `
      SELECT
        o.id,
        o.order_number,
        o.shop_id,
        o.dealer_id,
        o.status,
        o.payment_method,
        o.payment_status,
        o.total_amount,
        d.verification_status AS dealer_verification_status

      FROM orders o

      INNER JOIN dealers d
        ON d.id = o.dealer_id

      WHERE o.id = $1
        AND d.owner_user_id = $2

      FOR UPDATE OF o
      `,
      [orderId, userId]
    );

    if (orderResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Order not found"
      });
    }

    const order = orderResult.rows[0];

    // --------------------------------------------------------
    // 3. Cancellation is allowed only for PLACED orders
    // --------------------------------------------------------

    if (order.status !== "PLACED") {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message:
          `Order cannot be cancelled because its current status is ${order.status}`,
        current_status: order.status,
        required_status: "PLACED"
      });
    }

    // --------------------------------------------------------
    // 4. Paid UPI orders cannot be cancelled yet.
    //
    // A refund workflow has not been implemented, so we must
    // never cancel a successfully paid order and leave the
    // payment without a corresponding refund.
    // --------------------------------------------------------

    if (
      order.payment_method === "UPI" &&
      order.payment_status === "PAID"
    ) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message:
          "Paid UPI orders cannot be cancelled because the refund workflow is not available yet",
        payment_status: order.payment_status
      });
    }

    // --------------------------------------------------------
    // 5. Get all order items + reservations.
    // Lock reservation rows so two cancellation requests cannot
    // release the same inventory reservation.
    // --------------------------------------------------------

    const reservationResult = await client.query(
      `
      SELECT
        oi.id AS order_item_id,
        oi.dealer_product_id,
        oi.quantity AS order_item_quantity,

        sr.id AS reservation_id,
        sr.inventory_id,
        sr.reserved_quantity,
        sr.status AS reservation_status

      FROM order_items oi

      LEFT JOIN stock_reservations sr
        ON sr.order_item_id = oi.id

      WHERE oi.order_id = $1

      ORDER BY oi.created_at ASC

      FOR UPDATE OF oi
      `,
      [orderId]
    );

    if (reservationResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(409).json({
        message: "Order has no order items and cannot be cancelled"
      });
    }

    const rows = reservationResult.rows;

    // --------------------------------------------------------
    // 6. Validate reservation integrity before changing
    //    anything.
    // --------------------------------------------------------

    for (const item of rows) {
      if (!item.reservation_id) {
        await client.query("ROLLBACK");

        return res.status(409).json({
          message:
            `Stock reservation not found for order item ${item.order_item_id}`
        });
      }

      if (item.reservation_status !== "RESERVED") {
        await client.query("ROLLBACK");

        return res.status(409).json({
          message:
            `Order cannot be cancelled because reservation ${item.reservation_id} ` +
            `is already ${item.reservation_status}`,
          reservation_id: item.reservation_id,
          reservation_status: item.reservation_status
        });
      }

      const quantity = Number(item.reserved_quantity);

      if (!Number.isFinite(quantity) || quantity <= 0) {
        await client.query("ROLLBACK");

        return res.status(409).json({
          message:
            `Invalid reserved quantity for reservation ${item.reservation_id}`
        });
      }
    }

    // --------------------------------------------------------
    // 7. Release each reservation and inventory quantity.
    // --------------------------------------------------------

    const releasedItems = [];

    for (const item of rows) {
      const quantity = Number(item.reserved_quantity);

      // ------------------------------------------------------
      // Lock inventory row
      // ------------------------------------------------------

      const inventoryResult = await client.query(
        `
        SELECT
          id,
          physical_quantity,
          reserved_quantity,
          in_transit_quantity
        FROM inventory
        WHERE id = $1
        FOR UPDATE
        `,
        [item.inventory_id]
      );

      if (inventoryResult.rows.length === 0) {
        await client.query("ROLLBACK");

        return res.status(404).json({
          message:
            `Inventory ${item.inventory_id} not found`
        });
      }

      const inventory = inventoryResult.rows[0];

      const physicalQuantity =
        Number(inventory.physical_quantity);

      const reservedQuantity =
        Number(inventory.reserved_quantity);

      // ------------------------------------------------------
      // Safety check
      // ------------------------------------------------------

      if (reservedQuantity < quantity) {
        await client.query("ROLLBACK");

        return res.status(409).json({
          message:
            `Reserved inventory is insufficient for inventory ${item.inventory_id}`,
          reserved_quantity: reservedQuantity,
          release_quantity: quantity
        });
      }

      // ------------------------------------------------------
      // Release inventory reservation.
      //
      // Physical stock does NOT change because the product was
      // never delivered. Only reserved_quantity is released.
      // ------------------------------------------------------

      const updatedInventoryResult = await client.query(
        `
        UPDATE inventory
        SET
          reserved_quantity = reserved_quantity - $1,
          updated_at = NOW()
        WHERE id = $2
        RETURNING
          id,
          physical_quantity,
          reserved_quantity,
          in_transit_quantity,
          updated_at
        `,
        [
          quantity,
          item.inventory_id
        ]
      );

      const updatedInventory =
        updatedInventoryResult.rows[0];

      // ------------------------------------------------------
      // Inventory audit transaction
      // ------------------------------------------------------

      await client.query(
        `
        INSERT INTO inventory_transactions (
          dealer_product_id,
          transaction_type,
          quantity,
          reference_type,
          reference_id,
          previous_quantity,
          new_quantity,
          created_by,
          created_at
        )
        VALUES (
          $1,
          'RELEASE_RESERVATION',
          $2,
          'ORDER',
          $3,
          $4,
          $5,
          NULL,
          NOW()
        )
        `,
        [
          item.dealer_product_id,
          quantity,
          orderId,
          physicalQuantity,
          Number(updatedInventory.physical_quantity)
        ]
      );

      // ------------------------------------------------------
      // Mark reservation as RELEASED
      // ------------------------------------------------------

      const reservationUpdateResult = await client.query(
        `
        UPDATE stock_reservations
        SET
          status = 'RELEASED',
          released_at = NOW(),
          updated_at = NOW()
        WHERE id = $1
          AND status = 'RESERVED'
        RETURNING id, status, released_at, updated_at
        `,
        [item.reservation_id]
      );

      console.log(
        "Reservation update result:",
        reservationUpdateResult.rows
      );

      // ------------------------------------------------------
      // Mark order item as CANCELLED
      // ------------------------------------------------------

      await client.query(
        `
        UPDATE order_items
        SET
          status = 'CANCELLED',
          updated_at = NOW()
        WHERE id = $1
        `,
        [item.order_item_id]
      );

      releasedItems.push({
        order_item_id: item.order_item_id,
        reservation_id: item.reservation_id,
        dealer_product_id: item.dealer_product_id,
        released_quantity: quantity,
        inventory_id: item.inventory_id,
        remaining_reserved_quantity:
          Number(updatedInventory.reserved_quantity)
      });
    }

    // --------------------------------------------------------
    // 8. Cancel the order
    // --------------------------------------------------------

    const cancelledOrderResult = await client.query(
      `
      UPDATE orders
      SET
        status = 'CANCELLED',
        cancelled_at = NOW(),
        updated_at = NOW()
      WHERE id = $1
      RETURNING
        id,
        order_number,
        shop_id,
        dealer_id,
        status,
        subtotal,
        discount_amount,
        tax_amount,
        total_amount,
        payment_method,
        payment_status,
        placed_at,
        confirmed_at,
        completed_at,
        cancelled_at,
        created_at,
        updated_at
      `,
      [orderId]
    );

    if (cancelledOrderResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Order not found while cancelling"
      });
    }

    await client.query("COMMIT");

    return res.status(200).json({
      message: "Order cancelled successfully",
      order: cancelledOrderResult.rows[0],
      released_items: releasedItems
    });

  } catch (error) {

    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error(
        "Cancel Order Rollback Error:",
        rollbackError
      );
    }

    console.error(
      "Cancel Order Error:",
      error
    );

    return res.status(500).json({
      message: "Internal server error",
      error: error.message
    });

  } finally {
    client.release();
  }
};


// ============================================================
// DELIVERY COMPATIBILITY LAYER
// ============================================================
//
// The actual delivery business logic now lives in
// deliveryController.js.
//
// These functions remain here only so the existing
// /api/orders/:orderId/... APIs continue to work.
//
// ============================================================


// ============================================================
// RESOLVE DELIVERY ID FROM ORDER ID
// ============================================================

const resolveDeliveryId = async (orderId) => {

  const result = await pool.query(
    `
    SELECT
      id
    FROM deliveries
    WHERE order_id = $1
    ORDER BY created_at DESC
    LIMIT 1
    `,
    [orderId]
  );

  if (result.rows.length === 0) {
    return null;
  }

  return result.rows[0].id;
};

// ============================================================
// ASSIGN DELIVERY HELPER
// ============================================================

const assignDelivery = async (req, res) => {
  try {
    const { orderId } = req.params;

    if (!orderId) {
      return res.status(400).json({
        message: "orderId is required"
      });
    }

    // The old route receives orderId in the URL,
    // while the dedicated controller expects it in req.body.
    req.body = {
      ...(req.body || {}),
      orderId
    };

    return dedicatedAssignDelivery(req, res);

  } catch (error) {
    console.error("COMPATIBILITY ASSIGN DELIVERY ERROR:", error);

    return res.status(500).json({
      message: "Internal server error",
      error: error.message
    });
  }
};


// ============================================================
// START DELIVERY / OUT FOR DELIVERY
// ============================================================

const startDelivery = async (req, res) => {
  try {
    const { orderId } = req.params;

    if (!orderId) {
      return res.status(400).json({
        message: "orderId is required"
      });
    }

    const deliveryId = await resolveDeliveryId(orderId);

    if (!deliveryId) {
      return res.status(404).json({
        message: "Delivery not found for this order"
      });
    }

    req.params.deliveryId = deliveryId;

    return dedicatedStartDelivery(req, res);

  } catch (error) {
    console.error(
      "COMPATIBILITY START DELIVERY ERROR:",
      error
    );

    return res.status(500).json({
      message: "Internal server error",
      error: error.message
    });
  }
};


// ============================================================
// DELIVERY ATTEMPTED
// ============================================================
//
// OLD API:
// PATCH /api/orders/:orderId/delivery-attempt
//
// NEW BUSINESS LOGIC:
// deliveryController.deliveryAttempt
//
// NOTE:
// OTP generation is intentionally NOT done here.
// The dedicated flow separates:
//
// OUT_FOR_DELIVERY
//        ↓
// DELIVERY_ATTEMPTED
//        ↓
// GENERATE OTP
//
// ============================================================

const deliveryAttempt = async (req, res) => {

  try {

    const { orderId } = req.params;

    if (!orderId) {
      return res.status(400).json({
        message: "orderId is required"
      });
    }

    const deliveryId =
      await resolveDeliveryId(orderId);

    if (!deliveryId) {
      return res.status(404).json({
        message: "Delivery not found for this order"
      });
    }

    req.params.deliveryId = deliveryId;

    return dedicatedDeliveryAttempt(req, res);

  } catch (error) {

    console.error(
      "COMPATIBILITY DELIVERY ATTEMPT ERROR:",
      error
    );

    return res.status(500).json({
      message: "Internal server error",
      error: error.message
    });

  }

};


// ============================================================
// VERIFY DELIVERY OTP
// ============================================================
//
// OLD API:
// PATCH /api/orders/:orderId/verify-otp
//
// OLD BODY:
// {
//   "otpCode": "123456"
// }
//
// NEW API:
// POST /api/deliveries/:deliveryId/verify-otp
//
// NEW BODY:
// {
//   "otp": "123456"
// }
//
// This wrapper translates the old API format to the new one.
//
// ============================================================

const verifyDeliveryOtp = async (req, res) => {

  try {

    const { orderId } = req.params;

    const { otpCode } = req.body;

    if (!orderId) {
      return res.status(400).json({
        message: "orderId is required"
      });
    }

    if (!otpCode) {
      return res.status(400).json({
        message: "OTP code is required"
      });
    }

    const deliveryId =
      await resolveDeliveryId(orderId);

    if (!deliveryId) {
      return res.status(404).json({
        message: "Delivery not found for this order"
      });
    }

    req.params.deliveryId = deliveryId;

    req.body.otp = otpCode;

    return dedicatedVerifyDeliveryOTP(req, res);

  } catch (error) {

    console.error(
      "COMPATIBILITY VERIFY OTP ERROR:",
      error
    );

    return res.status(500).json({
      message: "Internal server error",
      error: error.message
    });

  }

};


// ============================================================
// RESEND DELIVERY OTP
// ============================================================
//
// OLD API:
// PATCH /api/orders/:orderId/resend-otp
//
// NEW BUSINESS LOGIC:
// deliveryController.resendDeliveryOTP
//
// ============================================================

const resendDeliveryOtp = async (req, res) => {

  try {

    const { orderId } = req.params;

    if (!orderId) {
      return res.status(400).json({
        message: "orderId is required"
      });
    }

    const deliveryId =
      await resolveDeliveryId(orderId);

    if (!deliveryId) {
      return res.status(404).json({
        message: "Delivery not found for this order"
      });
    }

    req.params.deliveryId = deliveryId;

    return dedicatedResendDeliveryOTP(req, res);

  } catch (error) {

    console.error(
      "COMPATIBILITY RESEND OTP ERROR:",
      error
    );

    return res.status(500).json({
      message: "Internal server error",
      error: error.message
    });

  }

};

module.exports = {
  placeOrder,
  confirmOrder,
  getShopOrders,
  getDealerOrders,
  getDealerOrderSummary,
  getOrderById,
  cancelOrder,
  assignDelivery,
  startDelivery,
  deliveryAttempt,
  verifyDeliveryOtp,
  resendDeliveryOtp
};