const pool = require("../config/db");

const accountLinks = `FROM credit_accounts ca
  JOIN dealer_shopkeepers ds ON ds.id = ca.dealer_shopkeeper_id
  JOIN dealers d ON d.id = ds.dealer_id
  JOIN shops s ON s.id = ds.shop_id`;

async function dealerAccounts(req, res) {
  const { rows } = await pool.query(
    `SELECT ca.id, ca.current_balance AS amount_due, s.shop_name ${accountLinks}
     WHERE d.owner_user_id = $1 AND ca.status = 'ACTIVE' ORDER BY s.shop_name, ca.id`,
    [req.user.userId]
  );
  res.json({ accounts: rows });
}

async function schedule(req, res) {
  const date = new Date(req.body?.scheduled_at || "");
  if (!Number.isFinite(date.valueOf()) || date <= new Date()) {
    return res.status(400).json({ message: "Choose a reminder time in the future." });
  }
  const { rows } = await pool.query(
    `INSERT INTO payment_notifications (credit_account_id, scheduled_at, created_by)
     SELECT ca.id, $2, $3 ${accountLinks}
     WHERE ca.id = $1 AND d.owner_user_id = $3 AND d.verification_status = 'VERIFIED'
       AND ca.status = 'ACTIVE' AND ca.current_balance > 0
     RETURNING id, scheduled_at, status`,
    [req.params.creditAccountId, date.toISOString(), req.user.userId]
  );
  if (!rows.length) return res.status(409).json({ message: "The account has no outstanding balance or is unavailable." });
  return res.status(201).json({ message: "Payment reminder scheduled.", notification: rows[0] });
}

async function list(req, res) {
  const { rows } = await pool.query(
    `SELECT pn.id, pn.scheduled_at, pn.sent_at, pn.status, pn.created_at,
       ca.current_balance AS amount_due, d.business_name AS distributor_name,
       COALESCE(purchases.orders, '[]'::json) AS purchases,
       reply.id AS response_id, reply.response_type, reply.partial_amount, reply.promised_date,
       reply.requires_payment_confirmation,
       EXISTS (SELECT 1 FROM payments p WHERE p.credit_account_id = ca.id
         AND p.reference_type = 'REMINDER_RESPONSE' AND p.reference_id = reply.id) AS payment_confirmed
     ${accountLinks}
     JOIN payment_notifications pn ON pn.credit_account_id = ca.id
     LEFT JOIN LATERAL (
       SELECT json_agg(p ORDER BY p.created_at DESC, p.id) AS orders FROM (
         SELECT o.id, o.order_number, o.total_amount, o.created_at,
           (SELECT COALESCE(json_agg(json_build_object('name', oi.product_name, 'quantity', oi.quantity, 'unit', oi.unit)
             ORDER BY oi.product_name, oi.id), '[]'::json)
             FROM order_items oi WHERE oi.order_id = o.id AND oi.status NOT IN ('CANCELLED','RETURNED')) AS items
         FROM orders o
         WHERE o.dealer_id = ds.dealer_id AND o.shop_id = ds.shop_id AND EXISTS (
           SELECT 1 FROM ledger_entries l
           WHERE l.credit_account_id = ca.id AND l.reference_type = 'ORDER' AND l.reference_id = o.id
             AND l.entry_type = 'ORDER_CREDIT' AND l.created_at >= COALESCE((
               SELECT MAX(z.created_at) FROM ledger_entries z WHERE z.credit_account_id = ca.id AND z.new_balance = 0
             ), '-infinity'::timestamptz)
         )
       ) p
     ) purchases ON TRUE
     LEFT JOIN LATERAL (
       SELECT id, response_type, partial_amount, promised_date, requires_payment_confirmation FROM payment_notification_responses
       WHERE payment_notification_id = pn.id ORDER BY responded_at DESC, id DESC LIMIT 1
     ) reply ON TRUE
     WHERE ca.id = $1 AND ($2 = 'DEALER' OR pn.status IN ('SENT','AWAITING_RESPONSE','RESPONDED'))
     ORDER BY pn.scheduled_at DESC, pn.id`,
    [req.params.creditAccountId, req.user.role]
  );
  res.json({ notifications: rows });
}

async function reply(req, res) {
  const { response_type, partial_amount } = req.body || {};
  const partial = response_type === "PAY_PARTIAL";
  if (!partial && response_type !== "PAY_TOMORROW") {
    return res.status(400).json({ message: "Choose Pay tomorrow or Partial payment." });
  }
  if (partial && (!/^\d+(\.\d{1,2})?$/.test(String(partial_amount)) || Number(partial_amount) <= 0)) {
    return res.status(400).json({ message: "Enter a valid partial payment amount." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [reminder] } = await client.query(
      `SELECT pn.id, pn.status, pn.scheduled_at, ca.id AS account_id, ca.current_balance, ca.status AS account_status
       ${accountLinks} JOIN payment_notifications pn ON pn.credit_account_id = ca.id
       WHERE pn.id = $1 AND s.owner_user_id = $2 FOR UPDATE OF pn, ca`,
      [req.params.notificationId, req.user.userId]
    );
    if (!reminder || !["SENT", "AWAITING_RESPONSE"].includes(reminder.status) ||
        reminder.account_status !== "ACTIVE" || Number(reminder.current_balance) <= 0 ||
        (partial && Number(partial_amount) >= Number(reminder.current_balance))) {
      await client.query("ROLLBACK");
      if (!reminder) return res.status(404).json({ message: "Reminder not found." });
      return res.status(409).json({ message: "This reminder is unavailable or the partial amount is not below the current balance." });
    }

    await client.query(
      `INSERT INTO payment_notification_responses
       (payment_notification_id, response_type, partial_amount, promised_date, created_by, requires_payment_confirmation)
       VALUES ($1, $2::varchar, $3, CASE WHEN $2::varchar = 'PAY_TOMORROW'
         THEN (NOW() AT TIME ZONE 'Asia/Kolkata')::date + 1 END, $4, $5)`,
      [reminder.id, response_type, partial ? partial_amount : null, req.user.userId, partial]
    );
    await client.query("UPDATE payment_notifications SET status = 'RESPONDED', updated_at = NOW() WHERE id = $1", [reminder.id]);
    if (!partial) {
      await client.query(
        `INSERT INTO payment_notifications (credit_account_id, scheduled_at, created_by)
         SELECT $1, ((NOW() AT TIME ZONE 'Asia/Kolkata')::date + 1 +
             ($2::timestamptz AT TIME ZONE 'Asia/Kolkata')::time) AT TIME ZONE 'Asia/Kolkata', $3
         WHERE NOT EXISTS (
           SELECT 1 FROM payment_notifications WHERE credit_account_id = $1 AND status = 'SCHEDULED'
             AND (scheduled_at AT TIME ZONE 'Asia/Kolkata')::date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date + 1
         )`,
        [reminder.account_id, reminder.scheduled_at, req.user.userId]
      );
    }
    await client.query("COMMIT");
    return res.json({ message: partial ? "Partial payment proposal sent to your distributor." : "Reply sent. A reminder is scheduled for tomorrow." });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { dealerAccounts, schedule, list, reply };
