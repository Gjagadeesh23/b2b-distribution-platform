const pool = require('../config/db');

async function getMyBills(req, res) {
  try {
    const result = await pool.query(`
      WITH own_shops AS (
        SELECT s.id FROM shops s JOIN users u ON u.id=s.owner_user_id
        WHERE s.owner_user_id=$1 AND s.status='ACTIVE' AND u.status='ACTIVE'
      ), bills AS (
        SELECT o.id, o.order_number, o.dealer_id, d.business_name AS distributor_name,
          d.business_phone AS distributor_phone, o.created_at, o.status,
          o.total_amount, o.payment_status,
          CASE WHEN o.payment_status='PAID' OR o.status NOT IN ('DELIVERED','COMPLETED') THEN 0 ELSE o.total_amount END AS amount_due,
          CASE WHEN o.payment_status='PAID' THEN 'PAID' WHEN o.status NOT IN ('DELIVERED','COMPLETED') THEN 'AWAITING_RECEIPT' ELSE 'UNPAID' END AS bill_state
        FROM orders o JOIN own_shops s ON s.id=o.shop_id JOIN dealers d ON d.id=o.dealer_id
        WHERE o.payment_method='UPI' AND o.status <> 'CANCELLED'
      ), credits AS (
        SELECT ca.id AS credit_account_id, ds.dealer_id, ds.shop_id,
          d.business_name AS distributor_name, d.business_phone AS distributor_phone,
          ca.current_balance AS amount_due, ca.status AS account_status, ds.payment_terms
        FROM credit_accounts ca JOIN dealer_shopkeepers ds ON ds.id=ca.dealer_shopkeeper_id
        JOIN own_shops s ON s.id=ds.shop_id JOIN dealers d ON d.id=ds.dealer_id
      )
      , credit_orders AS (
        SELECT o.id,o.order_number,o.dealer_id,s.id AS shop_id,d.business_name AS distributor_name,
          o.total_amount,o.status,o.payment_status,o.created_at,
          CASE WHEN o.payment_status='CREDIT_DECLINED' THEN 'DECLINED'
            WHEN o.status='PLACED' THEN 'AWAITING_APPROVAL' ELSE 'APPROVED' END AS credit_decision
        FROM orders o JOIN own_shops s ON s.id=o.shop_id JOIN dealers d ON d.id=o.dealer_id
        WHERE o.payment_method='CREDIT' AND o.status NOT IN ('CANCELLED','DELIVERED','COMPLETED')
      )
      SELECT
        COALESCE((SELECT json_agg(b ORDER BY b.created_at DESC,b.id) FROM bills b),'[]'::json) AS bills,
        COALESCE((SELECT json_agg(c ORDER BY c.distributor_name,c.credit_account_id) FROM credits c),'[]'::json) AS credit_accounts,
        COALESCE((SELECT json_agg(c ORDER BY c.created_at DESC,c.id) FROM credit_orders c),'[]'::json) AS credit_orders
    `, [req.user.userId]);
    return res.json(result.rows[0]);
  } catch {
    return res.status(500).json({ message: 'Unable to load bills and dues' });
  }
}

module.exports = { getMyBills };
