const pool = require("../config/db");
const { isValidUUID } = require("../utils/validation");

const statuses = ["PENDING", "APPROVED", "COMPLETED", "REJECTED", "CANCELLED", "IN_TRANSIT", "RECEIVED"];
const quantity = value => (typeof value === "number" || typeof value === "string") && String(value).trim() !== "" && Number.isSafeInteger(Number(value)) && Number(value) > 0 && Number(value) <= 1000000;
const fail = (code, message) => { const error = new Error(message); error.status = code; throw error; };
const participant = `(($2 = 'SHOPKEEPER' AND s.owner_user_id = $1) OR ($2 = 'DEALER' AND d.owner_user_id = $1))`;
const from = `FROM restock_requests rr
  JOIN dealer_shopkeepers ds ON ds.id = rr.dealer_shopkeeper_id
  JOIN shops s ON s.id = ds.shop_id
  JOIN dealers d ON d.id = ds.dealer_id
  JOIN dealer_products dp ON dp.id = rr.dealer_product_id
  JOIN products p ON p.id = dp.product_id`;
const fields = `rr.*, ds.dealer_id, ds.shop_id, s.shop_name,
  d.business_name AS distributor_name, dp.product_id, dp.selling_price,
  p.name AS product_name, p.brand, p.unit,
  COALESCE(i.physical_quantity, 0) AS physical_quantity,
  COALESCE(i.in_transit_quantity, 0) AS in_transit_quantity`;

const createRestockController = db => {
  const handler = (roles, work, transactional = false) => async (req, res) => {
    let client;
    let started = false;
    try {
      if (!req.user?.userId) fail(401, "Authentication required");
      if (!roles.includes(req.user.role)) fail(403, "You cannot perform this action");
      if (req.params?.requestId && !isValidUUID(req.params.requestId)) fail(400, "Invalid request ID");
      client = transactional ? await db.connect() : db;
      if (transactional) { await client.query("BEGIN"); started = true; }
      const result = await work(req, client);
      if (started) { await client.query("COMMIT"); started = false; }
      return res.status(result.code || 200).json(result.body);
    } catch (error) {
      if (started) {
        try { await client.query("ROLLBACK"); } catch (rollbackError) { console.error("Restock rollback failed:", rollbackError); }
      }
      if (!error.status) console.error("Restock operation failed:", error);
      return res.status(error.status || 500).json({ message: error.status ? error.message : "Unable to update restock requests. Please try again." });
    } finally { if (transactional && client) client.release(); }
  };

  const ownedRequest = async (req, client) => {
    const result = await client.query(`SELECT rr.* ${from} WHERE ${participant} AND rr.id = $3 FOR UPDATE OF rr`, [req.user.userId, req.user.role, req.params.requestId]);
    if (!result.rows.length) fail(404, "Restock request not found");
    return result.rows[0];
  };

  const createRestockRequest = handler(["SHOPKEEPER"], async (req, client) => {
    const { dealer_shopkeeper_id, dealer_product_id, requested_quantity, notes = "" } = req.body || {};
    if (!isValidUUID(dealer_shopkeeper_id) || !isValidUUID(dealer_product_id)) fail(400, "Select a valid product and distributor");
    if (!quantity(requested_quantity)) fail(400, "Requested quantity must be a whole number between 1 and 1,000,000");
    if (typeof notes !== "string" || notes.length > 1000) fail(400, "Notes must be at most 1,000 characters");
    const eligible = await client.query(`SELECT ds.id FROM dealer_shopkeepers ds
      JOIN shops s ON s.id = ds.shop_id JOIN dealers d ON d.id = ds.dealer_id
      JOIN dealer_products dp ON dp.dealer_id = ds.dealer_id JOIN products p ON p.id = dp.product_id
      WHERE ds.id = $1 AND dp.id = $2 AND s.owner_user_id = $3
        AND ds.status = 'ACTIVE' AND s.status = 'ACTIVE' AND dp.status = 'ACTIVE'
        AND p.status = 'ACTIVE' AND d.verification_status = 'VERIFIED'
      FOR UPDATE OF ds`, [dealer_shopkeeper_id, dealer_product_id, req.user.userId]);
    if (!eligible.rows.length) fail(404, "Product or active distributor relationship not found");
    // Lock the relationship before checking to serialize duplicate submissions.
    const existing = await client.query(`SELECT id FROM restock_requests WHERE dealer_shopkeeper_id = $1 AND dealer_product_id = $2 AND status IN ('PENDING', 'APPROVED', 'IN_TRANSIT')`, [dealer_shopkeeper_id, dealer_product_id]);
    if (existing.rows.length) fail(409, "An open request already exists for this product and distributor. Track it below before requesting again.");
    const result = await client.query(`INSERT INTO restock_requests (dealer_shopkeeper_id, dealer_product_id, requested_quantity, notes) VALUES ($1, $2, $3, $4) RETURNING *`, [dealer_shopkeeper_id, dealer_product_id, Number(requested_quantity), notes.trim() || null]);
    return { code: 201, body: { message: "Restock request sent to your distributor", restock_request: result.rows[0] } };
  }, true);

  const getAllRestockRequests = handler(["SHOPKEEPER", "DEALER"], async (req, client) => {
    const { status = "", search = "" } = req.query || {};
    if (status && !statuses.includes(status)) fail(400, "Invalid restock status");
    if (typeof search !== "string" || search.length > 100) fail(400, "Search must be at most 100 characters");
    const result = await client.query(`SELECT ${fields} ${from}
      LEFT JOIN inventory i ON i.dealer_product_id = dp.id
      WHERE ${participant} AND ($3 = '' OR rr.status = $3)
        AND ($4 = '' OR p.name ILIKE $4 OR d.business_name ILIKE $4 OR s.shop_name ILIKE $4)
      ORDER BY rr.created_at DESC, rr.id DESC`, [req.user.userId, req.user.role, status, search.trim() ? `%${search.trim()}%` : ""]);
    return { body: { restock_requests: result.rows } };
  });

  const getRestockRequest = handler(["SHOPKEEPER", "DEALER"], async (req, client) => {
    const result = await client.query(`SELECT ${fields} ${from} LEFT JOIN inventory i ON i.dealer_product_id = dp.id WHERE ${participant} AND rr.id = $3`, [req.user.userId, req.user.role, req.params.requestId]);
    if (!result.rows.length) fail(404, "Restock request not found");
    return { body: { restock_request: result.rows[0] } };
  });

  const approveRestockRequest = handler(["DEALER"], async (req, client) => {
    const approved = req.body?.approved_quantity;
    if (!quantity(approved)) fail(400, "Approved quantity must be a whole number between 1 and 1,000,000");
    const request = await ownedRequest(req, client);
    if (request.status !== "PENDING") fail(409, "Only pending requests can be approved");
    if (Number(approved) > Number(request.requested_quantity)) fail(400, "Approved quantity cannot exceed requested quantity");
    const inventory = await client.query(`SELECT * FROM inventory WHERE dealer_product_id = $1 FOR UPDATE`, [request.dealer_product_id]);
    if (!inventory.rows.length) fail(409, "Add an inventory record for this product before approving the request");
    const previous = Number(inventory.rows[0].in_transit_quantity);
    const next = previous + Number(approved);
    await client.query(`UPDATE inventory SET in_transit_quantity = $1, updated_at = NOW() WHERE id = $2`, [next, inventory.rows[0].id]);
    const result = await client.query(`UPDATE restock_requests SET approved_quantity = $1, status = 'APPROVED', approved_at = NOW(), updated_at = NOW() WHERE id = $2 RETURNING *`, [Number(approved), request.id]);
    await client.query(`INSERT INTO inventory_transactions (dealer_product_id, transaction_type, quantity, reference_type, reference_id, previous_quantity, new_quantity) VALUES ($1, 'DISPATCH', $2, 'RESTOCK', $3, $4, $5)`, [request.dealer_product_id, Number(approved), request.id, previous, next]);
    return { body: { message: "Request approved. Stock is now marked as incoming.", restock_request: result.rows[0] } };
  }, true);

  const completeRestockRequest = handler(["DEALER"], async (req, client) => {
    const request = await ownedRequest(req, client);
    if (request.status !== "APPROVED") fail(409, "Only approved requests can be completed");
    const inventory = await client.query(`SELECT * FROM inventory WHERE dealer_product_id = $1 FOR UPDATE`, [request.dealer_product_id]);
    if (!inventory.rows.length) fail(409, "Inventory record not found");
    const amount = Number(request.approved_quantity);
    if (!Number.isFinite(amount) || amount <= 0 || Number(inventory.rows[0].in_transit_quantity) < amount) fail(409, "Incoming stock is insufficient to complete this request");
    const previous = Number(inventory.rows[0].physical_quantity);
    const next = previous + amount;
    await client.query(`UPDATE inventory SET physical_quantity = $1, in_transit_quantity = in_transit_quantity - $2, updated_at = NOW() WHERE id = $3`, [next, amount, inventory.rows[0].id]);
    await client.query(`INSERT INTO inventory_transactions (dealer_product_id, transaction_type, quantity, reference_type, reference_id, previous_quantity, new_quantity) VALUES ($1, 'STOCK_IN', $2, 'RESTOCK', $3, $4, $5)`, [request.dealer_product_id, amount, request.id, previous, next]);
    const result = await client.query(`UPDATE restock_requests SET status = 'COMPLETED', completed_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *`, [request.id]);
    return { body: { message: "Stock received and added to the distributor's available inventory", restock_request: result.rows[0] } };
  }, true);

  const rejectRestockRequest = handler(["DEALER"], async (req, client) => {
    const reason = req.body?.rejection_reason;
    if (typeof reason !== "string" || !reason.trim() || reason.length > 500) fail(400, "Enter a rejection reason of at most 500 characters");
    const request = await ownedRequest(req, client);
    if (request.status !== "PENDING") fail(409, "Only pending requests can be rejected");
    const result = await client.query(`UPDATE restock_requests SET status = 'REJECTED', rejection_reason = $1, updated_at = NOW() WHERE id = $2 RETURNING *`, [reason.trim(), request.id]);
    return { body: { message: "Request rejected. The shopkeeper can see your reason.", restock_request: result.rows[0] } };
  }, true);

  const cancelRestockRequest = handler(["SHOPKEEPER"], async (req, client) => {
    const request = await ownedRequest(req, client);
    if (request.status !== "PENDING") fail(409, "Only pending requests can be cancelled");
    const result = await client.query(`UPDATE restock_requests SET status = 'CANCELLED', updated_at = NOW() WHERE id = $1 RETURNING *`, [request.id]);
    return { body: { message: "Restock request cancelled", restock_request: result.rows[0] } };
  }, true);

  return { createRestockRequest, getAllRestockRequests, getRestockRequest, approveRestockRequest, completeRestockRequest, rejectRestockRequest, cancelRestockRequest };
};
module.exports = { ...createRestockController(pool), createRestockController };
