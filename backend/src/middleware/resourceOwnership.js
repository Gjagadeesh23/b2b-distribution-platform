const pool = require("../config/db");
const { isValidUUID } = require("../utils/validation");

// Keep role checks on routes; this guard checks access to the specific record.
const createOwnershipGuard = (db, resource) => async (req, res, next) => {
  if (!req.user?.userId) return res.status(401).json({ message: "Authentication required" });
  const id = resource === "order" ? req.params.orderId || req.body?.orderId
    : req.params.creditAccountId || req.params.notificationId;
  if (!isValidUUID(id)) return res.status(400).json({ message: "Invalid resource ID" });
  const role = req.user.role;
  if (!["SHOPKEEPER", "DEALER", "DELIVERY_HELPER", "ADMIN"].includes(role)) {
    return res.status(403).json({ message: "Access denied" });
  }
  try {
    let query;
    if (resource === "order") {
      query = `SELECT o.id FROM orders o
        JOIN shops s ON s.id = o.shop_id
        JOIN dealers d ON d.id = o.dealer_id
        WHERE o.id = $1 AND (
          ($3 = 'SHOPKEEPER' AND s.owner_user_id = $2) OR
          ($3 = 'DEALER' AND d.owner_user_id = $2) OR
          ($3 = 'DELIVERY_HELPER' AND EXISTS (
            SELECT 1 FROM deliveries dl JOIN delivery_helpers h ON h.id = dl.helper_id
            WHERE dl.order_id = o.id AND h.user_id = $2
              AND dl.id = (SELECT id FROM deliveries WHERE order_id = o.id ORDER BY created_at DESC LIMIT 1)
          )) OR $3 = 'ADMIN')`;
    } else {
      query = `SELECT ca.id FROM credit_accounts ca
        JOIN dealer_shopkeepers ds ON ds.id = ca.dealer_shopkeeper_id
        JOIN shops s ON s.id = ds.shop_id
        JOIN dealers d ON d.id = ds.dealer_id
        WHERE ${req.params.notificationId
          ? "ca.id = (SELECT credit_account_id FROM payment_notifications WHERE id = $1)"
          : "ca.id = $1"} AND (
          ($3 = 'SHOPKEEPER' AND s.owner_user_id = $2) OR
          ($3 = 'DEALER' AND d.owner_user_id = $2))`;
    }
    const result = await db.query(query, [id, req.user.userId, role]);
    if (!result.rows.length) return res.status(404).json({ message: "Resource not found" });
    return next();
  } catch (error) {
    console.error("Resource ownership check failed:", error);
    return res.status(500).json({ message: "Unable to verify resource access" });
  }
};

module.exports = {
  createOwnershipGuard,
  orderOwnership: createOwnershipGuard(pool, "order"),
  creditOwnership: createOwnershipGuard(pool, "credit"),
};
