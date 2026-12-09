const pool = require('../config/db');
const { isValidUUID } = require('../utils/validation');

function requireCondition(condition, status, message) {
  if (!condition) throw Object.assign(new Error(message), { status });
}

async function ownedOrder(db, req, role, lock = false) {
  requireCondition(req.user?.role === role && isValidUUID(req.params.orderId), 403, 'Access denied');
  const result = await db.query(`SELECT o.*,s.owner_user_id AS shop_user_id,d.owner_user_id AS dealer_user_id,
      d.business_name,s.shop_name,d.verification_status
    FROM orders o JOIN shops s ON s.id=o.shop_id JOIN dealers d ON d.id=o.dealer_id
    JOIN users u ON u.id=$2 AND u.status='ACTIVE'
    WHERE o.id=$1 AND ${role === 'DEALER' ? "d.owner_user_id=$2 AND d.verification_status='VERIFIED'" : "s.owner_user_id=$2 AND s.status='ACTIVE'"}
    ${lock ? 'FOR UPDATE OF o' : ''}`, [req.params.orderId, req.user.userId]);
  requireCondition(result.rows.length, 404, 'Order not found');
  return result.rows[0];
}

async function transaction(req, res, role, action) {
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    const order = await ownedOrder(client, req, role, true);
    const result = await action(client, order);
    await client.query('COMMIT');
    return res.json(result);
  } catch (error) {
    if (client) await client.query('ROLLBACK');
    if (error.code === "23505") error = Object.assign(new Error("This request was already recorded with different details. Refresh and review the delivery."), { status: 409 });
    if (!error.status) console.error('Receipt workflow failed:', error.message);
    return res.status(error.status || 500).json({ message: error.status ? error.message : 'Unable to update delivery. Please try again.' });
  } finally {
    client?.release();
  }
}

async function event(db, dispatchId, userId, type, detail = {}) {
  await db.query('INSERT INTO delivery_events(dispatch_id,actor_id,event_type,detail,created_at) VALUES($1,$2,$3,$4,clock_timestamp())', [dispatchId, userId, type, JSON.stringify(detail)]);
}

async function notify(db, userId, orderId, title, message, key) {
  await db.query(`INSERT INTO user_notifications(user_id,order_id,title,message,dedupe_key)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT(dedupe_key) DO NOTHING`, [userId, orderId, title, message, key]);
}

async function dispatchOrder(req, res) {
  return transaction(req, res, 'DEALER', async (db, order) => {
    const previous = await db.query('SELECT * FROM delivery_dispatches WHERE order_id=$1', [order.id]);
    if (previous.rows.length) return { message: 'Dispatch already recorded', dispatch: previous.rows[0], duplicate: true };
    requireCondition(['CONFIRMED','DELIVERY_ASSIGNED','OUT_FOR_DELIVERY','DELIVERY_ATTEMPTED'].includes(order.status), 409, 'Confirm this order before dispatching it.');
    requireCondition(order.payment_status !== 'CREDIT_DECLINED', 409, 'Pay later must be approved before dispatch.');
    const items = await db.query(`SELECT oi.id,oi.dealer_product_id,oi.quantity,sr.id AS reservation_id,sr.status AS reservation_status,
        sr.reserved_quantity,i.id AS inventory_id,i.physical_quantity,i.reserved_quantity AS inventory_reserved
      FROM order_items oi JOIN stock_reservations sr ON sr.order_item_id=oi.id JOIN inventory i ON i.id=sr.inventory_id
      WHERE oi.order_id=$1 AND oi.status NOT IN ('CANCELLED','RETURNED') ORDER BY i.id,oi.id FOR UPDATE OF oi,sr,i`, [order.id]);
    const count = await db.query("SELECT COUNT(*)::int AS count FROM order_items WHERE order_id=$1 AND status NOT IN ('CANCELLED','RETURNED')", [order.id]);
    requireCondition(items.rows.length > 0 && items.rows.length === count.rows[0].count, 409, 'Every dispatched item needs a valid stock reservation.');
    let delivery = (await db.query('SELECT * FROM deliveries WHERE order_id=$1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE', [order.id])).rows[0];
    requireCondition(!delivery || !['DELIVERED','RETURNED','FAILED'].includes(delivery.status), 409, 'This delivery cannot be dispatched.');
    if (!delivery) delivery = (await db.query("INSERT INTO deliveries(order_id,helper_id,status) VALUES($1,NULL,'ASSIGNED') RETURNING *", [order.id])).rows[0];
    const dispatch = (await db.query('INSERT INTO delivery_dispatches(order_id,delivery_id,dispatched_by) VALUES($1,$2,$3) RETURNING *', [order.id, delivery.id, req.user.userId])).rows[0];
    for (const item of items.rows) {
      const quantity = Number(item.quantity);
      requireCondition(item.reservation_status === 'RESERVED' && Number(item.reserved_quantity) === quantity, 409, 'Stock reservations must match the order quantities.');
      const updated = await db.query(`UPDATE inventory SET physical_quantity=physical_quantity-$1,reserved_quantity=reserved_quantity-$1,updated_at=NOW()
        WHERE id=$2 AND physical_quantity >= $1 AND reserved_quantity >= $1 RETURNING physical_quantity`, [quantity, item.inventory_id]);
      requireCondition(updated.rowCount, 409, 'Warehouse stock is insufficient for dispatch.');
      await db.query(`INSERT INTO inventory_transactions(dealer_product_id,transaction_type,quantity,reference_type,reference_id,previous_quantity,new_quantity,created_by)
        VALUES($1,'DISPATCH',$2,'DELIVERY',$3,$4,$5,$6)`, [item.dealer_product_id, quantity, delivery.id, Number(updated.rows[0].physical_quantity) + quantity, Number(updated.rows[0].physical_quantity), req.user.userId]);
      await db.query("UPDATE stock_reservations SET status='CONSUMED',consumed_at=NOW(),updated_at=NOW() WHERE id=$1", [item.reservation_id]);
      await db.query('INSERT INTO delivery_dispatch_items(dispatch_id,order_item_id,dispatched_quantity) VALUES($1,$2,$3)', [dispatch.id, item.id, quantity]);
    }
    await db.query("UPDATE deliveries SET status='OUT_FOR_DELIVERY',out_for_delivery_at=COALESCE(out_for_delivery_at,NOW()),updated_at=NOW() WHERE id=$1", [delivery.id]);
    await db.query("UPDATE orders SET status='OUT_FOR_DELIVERY',updated_at=NOW() WHERE id=$1", [order.id]);
    await db.query("UPDATE order_items SET status='OUT_FOR_DELIVERY',updated_at=NOW() WHERE order_id=$1 AND status NOT IN ('CANCELLED','RETURNED')", [order.id]);
    await db.query("UPDATE delivery_otps SET status='EXPIRED',updated_at=NOW() WHERE delivery_id=$1 AND status IN ('ACTIVE','GENERATED')", [delivery.id]);
    await event(db, dispatch.id, req.user.userId, 'DISPATCHED');
    await notify(db, order.shop_user_id, order.id, 'Goods dispatched', `${order.business_name} dispatched order ${order.order_number}. Check the goods and confirm receipt when they arrive.`, 'dispatch:'+dispatch.id);
    return { message: 'Dispatched. The shopkeeper has been notified to confirm receipt.', dispatch };
  });
}

async function getReceipt(req, res) {
  try {
    const role = req.user?.role;
    requireCondition(['SHOPKEEPER','DEALER'].includes(role), 403, 'Access denied');
    await ownedOrder(pool, req, role);
    const dispatch = (await pool.query('SELECT * FROM delivery_dispatches WHERE order_id=$1', [req.params.orderId])).rows[0];
    if (!dispatch) return res.json({ dispatch: null, items: [], issues: [], events: [] });
    const items = await pool.query(`SELECT di.*,oi.product_name,oi.brand,oi.unit,oi.pack_size,oi.line_total
      FROM delivery_dispatch_items di JOIN order_items oi ON oi.id=di.order_item_id WHERE di.dispatch_id=$1 ORDER BY oi.product_name,oi.id`, [dispatch.id]);
    const issues = await pool.query('SELECT * FROM delivery_issues WHERE dispatch_id=$1 ORDER BY created_at DESC,id', [dispatch.id]);
    const events = await pool.query(`SELECT e.*,u.role AS actor_role FROM delivery_events e JOIN users u ON u.id=e.actor_id
      WHERE dispatch_id=$1 ORDER BY e.created_at,e.id`, [dispatch.id]);
    return res.json({ dispatch, items: items.rows, issues: issues.rows, events: events.rows });
  } catch (error) {
    return res.status(error.status || 500).json({ message: error.status ? error.message : 'Unable to load delivery receipt' });
  }
}

async function confirmReceipt(req, res) {
  const body = req.body || {};
  const name = typeof body.recipient_name === 'string' ? body.recipient_name.trim() : '';
  if (!isValidUUID(body.request_id) || !name || name.length > 150 || body.confirmed !== true || !Array.isArray(body.items) || body.items.length > 500) {
    return res.status(400).json({ message: 'Confirm the goods, enter the recipient name and provide valid received quantities.' });
  }
  const ids = new Set();
  const items = [];
  for (const item of body.items) {
    if (!item || typeof item !== "object") return res.status(400).json({ message: "Invalid receipt item" });
    const quantity = Number(item.quantity);
    if (!isValidUUID(item.order_item_id) || ids.has(item.order_item_id) || !Number.isFinite(quantity) || quantity < 0 || quantity > 999999999 || Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 0.00001) {
      return res.status(400).json({ message: 'Use unique order items and quantities with up to three decimal places.' });
    }
    ids.add(item.order_item_id);
    items.push({ order_item_id: item.order_item_id, quantity });
  }
  items.sort((a,b) => a.order_item_id.localeCompare(b.order_item_id));
  const payload = { recipient_name: name, items };
  return transaction(req, res, 'SHOPKEEPER', async (db, order) => {
    const dispatch = (await db.query('SELECT * FROM delivery_dispatches WHERE order_id=$1 FOR UPDATE', [order.id])).rows[0];
    requireCondition(dispatch, 409, 'The dealer must mark the goods dispatched first.');
    const previous = (await db.query('SELECT *,request_payload=$2::jsonb AS matches FROM delivery_receipts WHERE id=$1', [body.request_id, JSON.stringify(payload)])).rows[0];
    if (previous) {
      requireCondition(previous.dispatch_id === dispatch.id && previous.created_by === req.user.userId && previous.matches, 409, 'This receipt ID was already used with different details.');
      return { message: 'Receipt already recorded', duplicate: true, complete: !!dispatch.confirmed_at };
    }
    requireCondition(!dispatch.confirmed_at && ['OUT_FOR_DELIVERY','DELIVERY_ATTEMPTED'].includes(order.status), 409, 'This delivery has already been completed or cannot accept a receipt.');
    const existing = (await db.query('SELECT * FROM delivery_dispatch_items WHERE dispatch_id=$1 ORDER BY order_item_id FOR UPDATE', [dispatch.id])).rows;
    requireCondition(items.length === existing.length && items.every(item => existing.some(row => row.order_item_id === item.order_item_id)), 400, 'Include every dispatched item in the receipt.');
    let added = 0;
    for (const item of items) {
      const current = existing.find(row => row.order_item_id === item.order_item_id);
      const remaining = Math.round((Number(current.dispatched_quantity)-Number(current.received_quantity))*1000)/1000;
      requireCondition(item.quantity <= remaining, 409, 'A received quantity exceeds the remaining dispatched quantity. Refresh the receipt.');
      await db.query('UPDATE delivery_dispatch_items SET received_quantity=received_quantity+$1 WHERE dispatch_id=$2 AND order_item_id=$3', [item.quantity, dispatch.id, item.order_item_id]);
      added += item.quantity;
    }
    const pending = (await db.query('SELECT COUNT(*)::int AS count FROM delivery_dispatch_items WHERE dispatch_id=$1 AND received_quantity<dispatched_quantity', [dispatch.id])).rows[0].count;
    const openIssues = (await db.query("SELECT COUNT(*)::int AS count FROM delivery_issues WHERE dispatch_id=$1 AND status<>'RESOLVED'", [dispatch.id])).rows[0].count;
    const complete = pending === 0 && openIssues === 0;
    requireCondition(added > 0 || complete, 409, 'Enter newly received quantities or resolve the open delivery issues first.');
    await db.query('INSERT INTO delivery_receipts(id,dispatch_id,created_by,recipient_name,request_payload) VALUES($1,$2,$3,$4,$5)', [body.request_id, dispatch.id, req.user.userId, name, JSON.stringify(payload)]);
    await event(db, dispatch.id, req.user.userId, 'RECEIPT_RECORDED', payload);
    if (complete) {
      if (order.payment_method === 'CREDIT') {
        const account = (await db.query(`SELECT ca.* FROM credit_accounts ca JOIN dealer_shopkeepers ds ON ds.id=ca.dealer_shopkeeper_id
          WHERE ds.dealer_id=$1 AND ds.shop_id=$2 FOR UPDATE OF ca`, [order.dealer_id, order.shop_id])).rows[0];
        requireCondition(account, 409, 'The distributor credit account must be restored before completing this receipt.');
        const balance = (await db.query('UPDATE credit_accounts SET current_balance=current_balance+$1,updated_at=NOW() WHERE id=$2 RETURNING current_balance', [order.total_amount, account.id])).rows[0].current_balance;
        await db.query(`INSERT INTO ledger_entries(credit_account_id,entry_type,amount,previous_balance,new_balance,reference_type,reference_id,description,created_by)
          VALUES($1,'ORDER_CREDIT',$2,$3,$4,'ORDER',$5,$6,$7)`, [account.id, order.total_amount, account.current_balance, balance, order.id, `Shopkeeper confirmed ${order.order_number}`, req.user.userId]);
      }
      await db.query("UPDATE orders SET status='DELIVERED',completed_at=NOW(),updated_at=NOW() WHERE id=$1", [order.id]);
      await db.query("UPDATE order_items SET status='DELIVERED',updated_at=NOW() WHERE order_id=$1 AND status NOT IN ('CANCELLED','RETURNED')", [order.id]);
      await db.query("UPDATE deliveries SET status='DELIVERED',delivered_at=NOW(),updated_at=NOW() WHERE id=$1", [dispatch.delivery_id]);
      await db.query('UPDATE delivery_dispatches SET confirmed_by=$1,confirmed_at=NOW(),recipient_name=$2 WHERE id=$3', [req.user.userId, name, dispatch.id]);
      await event(db, dispatch.id, req.user.userId, 'DELIVERY_CONFIRMED', { recipient_name: name });
      await notify(db, order.dealer_user_id, order.id, 'Receipt confirmed', `${order.shop_name} confirmed all goods for ${order.order_number}.`, 'confirmed:'+dispatch.id);
    } else {
      await notify(db, order.dealer_user_id, order.id, 'Partial receipt recorded', `${order.shop_name} recorded received quantities for ${order.order_number}. Review the remaining goods and issues.`, 'partial:'+body.request_id);
    }
    return { message: complete ? 'Goods received. Delivery and billing are updated.' : 'Partial receipt saved. Remaining goods or issues still need confirmation.', complete };
  });
}

async function reportIssue(req, res) {
  const { kind, description } = req.body || {};
  if (!['NOT_RECEIVED','MISSING','DAMAGED','OTHER'].includes(kind) || typeof description !== 'string' || !description.trim() || description.trim().length > 2000) {
    return res.status(400).json({ message: 'Choose an issue type and describe the affected products and quantities (up to 2000 characters).' });
  }
  return transaction(req, res, 'SHOPKEEPER', async (db, order) => {
    const dispatch = (await db.query('SELECT * FROM delivery_dispatches WHERE order_id=$1 FOR UPDATE', [order.id])).rows[0];
    requireCondition(dispatch, 409, 'The dealer must record dispatch before a delivery issue can be reported.');
    const previous = await db.query("SELECT id FROM delivery_issues WHERE dispatch_id=$1 AND status<>'RESOLVED' AND kind=$2 AND description=$3", [dispatch.id, kind, description.trim()]);
    if (previous.rows.length) return { message: 'This issue is already open', duplicate: true };
    const issue = (await db.query('INSERT INTO delivery_issues(dispatch_id,reported_by,kind,description) VALUES($1,$2,$3,$4) RETURNING *', [dispatch.id, req.user.userId, kind, description.trim()])).rows[0];
    await event(db, dispatch.id, req.user.userId, 'ISSUE_REPORTED', { issue_id: issue.id, kind, description: description.trim() });
    await notify(db, order.dealer_user_id, order.id, 'Delivery issue reported', `${order.shop_name} reported ${kind.toLowerCase().replaceAll('_',' ')} for ${order.order_number}.`, 'issue:'+issue.id);
    return { message: dispatch.confirmed_at ? 'Issue sent to the dealer for review. The recorded receipt remains in the history.' : 'Issue sent to the dealer. Delivery stays open.', issue };
  });
}

async function updateIssue(req, res) {
  const role = req.user?.role;
  if (!['SHOPKEEPER','DEALER'].includes(role) || !isValidUUID(req.params.issueId)) return res.status(403).json({ message: 'Access denied' });
  const response = typeof req.body?.response === 'string' ? req.body.response.trim() : '';
  if (role === 'DEALER' && (!response || response.length > 2000)) return res.status(400).json({ message: 'Describe the resolution or next action (up to 2000 characters).' });
  if (role === 'SHOPKEEPER' && req.body?.resolved !== true) return res.status(400).json({ message: 'Confirm that this issue is resolved.' });
  return transaction(req, res, role, async (db, order) => {
    const issue = (await db.query(`SELECT i.*,dd.confirmed_at FROM delivery_issues i JOIN delivery_dispatches dd ON dd.id=i.dispatch_id
      WHERE i.id=$1 AND dd.order_id=$2 FOR UPDATE OF i`, [req.params.issueId, order.id])).rows[0];
    requireCondition(issue, 404, 'Delivery issue not found.');
    if (issue.status === 'RESOLVED') return { message: 'Issue already resolved', duplicate: true };
    if (role === 'DEALER') {
      if (issue.status === 'RESPONDED' && issue.dealer_response === response) return { message: 'This response was already sent.', duplicate: true };
      await db.query("UPDATE delivery_issues SET dealer_response=$1,status='RESPONDED',responded_by=$2,updated_at=NOW() WHERE id=$3", [response, req.user.userId, issue.id]);
      await event(db, issue.dispatch_id, req.user.userId, 'DEALER_RESPONSE', { issue_id: issue.id, response });
      await notify(db, order.shop_user_id, order.id, 'Dealer responded to delivery issue', response.slice(0,900), 'response:'+issue.id+':'+Date.now());
    } else {
      await db.query("UPDATE delivery_issues SET status='RESOLVED',resolved_by=$1,updated_at=NOW() WHERE id=$2", [req.user.userId, issue.id]);
      await event(db, issue.dispatch_id, req.user.userId, 'ISSUE_RESOLVED', { issue_id: issue.id });
      await notify(db, order.dealer_user_id, order.id, 'Delivery issue resolved', `${order.shop_name} marked the issue resolved.`, 'resolved:'+issue.id);
    }
    return { message: role === 'DEALER' ? 'Response sent to shopkeeper.' : 'Issue resolved. Review your receipt for any remaining goods.' };
  });
}

async function getNotifications(req, res) {
  try {
    const { rows } = await pool.query(`
      WITH inbox AS (
        SELECT id, order_id, NULL::uuid AS credit_account_id, title, message, read_at, created_at
        FROM user_notifications WHERE user_id = $1
        UNION ALL
        SELECT pn.id, NULL::uuid, ca.id, 'Payment reminder',
          d.business_name || ' · ₹' || ca.current_balance || ' outstanding',
          NULL::timestamptz, pn.sent_at
        FROM payment_notifications pn JOIN credit_accounts ca ON ca.id = pn.credit_account_id
        JOIN dealer_shopkeepers ds ON ds.id = ca.dealer_shopkeeper_id
        JOIN shops s ON s.id = ds.shop_id JOIN dealers d ON d.id = ds.dealer_id
        WHERE s.owner_user_id = $1 AND pn.status IN ('SENT','AWAITING_RESPONSE')
          AND ca.status = 'ACTIVE' AND ca.current_balance > 0
      )
      SELECT *, COUNT(*) FILTER (WHERE read_at IS NULL) OVER ()::int AS unread_count
      FROM inbox ORDER BY (read_at IS NULL) DESC, created_at DESC, id LIMIT 100`, [req.user.userId]);
    return res.json({ notifications: rows, unread_count: rows[0]?.unread_count || 0 });
  } catch {
    return res.status(500).json({ message: 'Unable to load notifications' });
  }
}

async function readNotification(req, res) {
  if (!isValidUUID(req.params.notificationId)) return res.status(400).json({ message: 'Invalid notification' });
  try {
    const result = await pool.query('UPDATE user_notifications SET read_at=COALESCE(read_at,NOW()) WHERE id=$1 AND user_id=$2 RETURNING id', [req.params.notificationId, req.user.userId]);
    return result.rowCount ? res.json({ message: 'Notification read' }) : res.status(404).json({ message: 'Notification not found' });
  } catch {
    return res.status(500).json({ message: 'Unable to update notification' });
  }
}

async function queueReceiptReminders(db = pool) {
  await db.query(`INSERT INTO user_notifications(user_id,order_id,title,message,dedupe_key)
    SELECT s.owner_user_id,o.id,'Confirm receipt of dispatched goods',
      'Order '||o.order_number||' is awaiting your receipt confirmation. Confirm received goods or report an issue.',
      'receipt-reminder:'||dd.id||':'||TO_CHAR(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD')
    FROM delivery_dispatches dd JOIN orders o ON o.id=dd.order_id JOIN shops s ON s.id=o.shop_id
    WHERE dd.confirmed_at IS NULL AND dd.dispatched_at<NOW()-INTERVAL '24 hours' AND o.status IN ('OUT_FOR_DELIVERY','DELIVERY_ATTEMPTED')
    ON CONFLICT(dedupe_key) DO NOTHING`);
}

module.exports = { dispatchOrder, getReceipt, confirmReceipt, reportIssue, updateIssue, getNotifications, readNotification, queueReceiptReminders };
