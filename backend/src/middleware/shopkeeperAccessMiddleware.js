const pool = require("../config/db");

const authorizeShopkeeperAccess = async (req, res, next) => {
  try {
    // --------------------------------------------------------
    // 1. Authentication must already have happened
    // --------------------------------------------------------

    if (!req.user) {
      return res.status(401).json({
        message: "Authentication required"
      });
    }

    // --------------------------------------------------------
    // 2. Only SHOPKEEPER can use this middleware
    // --------------------------------------------------------

    if (req.user.role !== "SHOPKEEPER") {
      return res.status(403).json({
        message: "Only shopkeepers can access this resource"
      });
    }

    const userId = req.user.userId;

    // --------------------------------------------------------
    // 3. Shop-based access
    // --------------------------------------------------------

    if (req.params.shopId) {
      const shopResult = await pool.query(
        `
        SELECT
          id,
          owner_user_id
        FROM shops
        WHERE id = $1
        `,
        [req.params.shopId]
      );

      if (shopResult.rows.length === 0) {
        return res.status(404).json({
          message: "Shop not found"
        });
      }

      const shop = shopResult.rows[0];

      if (shop.owner_user_id !== userId) {
        return res.status(403).json({
          message: "You do not have access to this shop"
        });
      }

      req.shop = shop;

      return next();
    }

    // --------------------------------------------------------
    // 4. Order-based access
    // --------------------------------------------------------

    if (req.params.orderId) {
      const orderResult = await pool.query(
        `
        SELECT
          o.id,
          o.shop_id,
          s.owner_user_id
        FROM orders o
        JOIN shops s
          ON s.id = o.shop_id
        WHERE o.id = $1
        `,
        [req.params.orderId]
      );

      if (orderResult.rows.length === 0) {
        return res.status(404).json({
          message: "Order not found"
        });
      }

      const order = orderResult.rows[0];

      if (order.owner_user_id !== userId) {
        return res.status(403).json({
          message: "You do not have access to this order"
        });
      }

      req.orderAccess = order;

      return next();
    }

    // --------------------------------------------------------
    // 5. Neither shopId nor orderId supplied
    // --------------------------------------------------------

    return res.status(400).json({
      message: "shopId or orderId is required"
    });

  } catch (error) {

    console.error(
      "Shopkeeper Access Middleware Error:",
      error
    );

    return res.status(500).json({
      message: "Internal server error"
    });
  }
};

module.exports = authorizeShopkeeperAccess;