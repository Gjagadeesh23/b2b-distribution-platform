const pool = require("../config/db");

const getDashboardStats = async (req, res) => {
  try {
    const userId = req.user.userId;

    // Find the shop owned by the logged-in user
    const shopResult = await pool.query(
      `
      SELECT id, shop_name
      FROM shops
      WHERE owner_user_id = $1
      LIMIT 1
      `,
      [userId]
    );

    if (shopResult.rows.length === 0) {
      return res.status(404).json({
        message: "Shop not found for this user",
      });
    }

    const shopId = shopResult.rows[0].id;

    // Orders
    const ordersResult = await pool.query(
      `
      SELECT COUNT(*) AS count
      FROM orders
      WHERE shop_id = $1
      `,
      [shopId]
    );

    // Deliveries
    const deliveriesResult = await pool.query(
      `
      SELECT COUNT(*) AS count
      FROM deliveries d
      INNER JOIN orders o ON o.id = d.order_id
      WHERE o.shop_id = $1
      `,
      [shopId]
    );

    // Payments
    const paymentsResult = await pool.query(
        `
        SELECT COUNT(*) AS count
        FROM payments p
        INNER JOIN credit_accounts ca
            ON ca.id = p.credit_account_id
        INNER JOIN dealer_shopkeepers ds
            ON ds.id = ca.dealer_shopkeeper_id
        WHERE ds.shop_id = $1
        `,
        [shopId]
        );

    // Restock requests
    const restockResult = await pool.query(
      `
      SELECT COUNT(*) AS count
      FROM restock_requests rr
      INNER JOIN dealer_shopkeepers ds
        ON ds.id = rr.dealer_shopkeeper_id
      WHERE ds.shop_id = $1
      `,
      [shopId]
    );

    res.json({
      shop: {
        id: shopId,
        name: shopResult.rows[0].shop_name,
      },
      stats: {
        orders: Number(ordersResult.rows[0].count),
        deliveries: Number(deliveriesResult.rows[0].count),
        payments: Number(paymentsResult.rows[0].count),
        restock: Number(restockResult.rows[0].count),
      },
    });
  } catch (error) {
    console.error("Dashboard stats error:", error);

    res.status(500).json({
      message: "Failed to fetch dashboard statistics",
    });
  }
};

module.exports = {
  getDashboardStats,
};