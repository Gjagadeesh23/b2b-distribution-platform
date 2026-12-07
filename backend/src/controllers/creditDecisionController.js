const pool = require('../config/db');

async function declinePayLater(req, res) {
  try {
    const result = await pool.query(`
      UPDATE orders o SET payment_status='CREDIT_DECLINED',updated_at=NOW()
      WHERE o.id=$1 AND o.status='PLACED' AND o.payment_method='CREDIT'
        AND o.payment_status='CREDIT'
        AND EXISTS (SELECT 1 FROM dealers d JOIN users u ON u.id=d.owner_user_id
          WHERE d.id=o.dealer_id AND d.owner_user_id=$2 AND d.verification_status='VERIFIED' AND u.status='ACTIVE')
      RETURNING o.id,o.status,o.payment_method,o.payment_status`, [req.params.orderId, req.user.userId]);
    if (!result.rowCount) return res.status(409).json({ message: 'Only a pending Pay later request can be declined.' });
    return res.json({ message: 'Pay later declined. The shopkeeper can switch this order to Pay now.', order: result.rows[0] });
  } catch {
    return res.status(500).json({ message: 'Unable to decline Pay later' });
  }
}

async function switchToPayNow(req, res) {
  try {
    const result = await pool.query(`
      UPDATE orders o SET payment_method='UPI',payment_status='PENDING',updated_at=NOW()
      WHERE o.id=$1 AND o.status='PLACED' AND o.payment_method='CREDIT'
        AND o.payment_status='CREDIT_DECLINED'
        AND EXISTS (SELECT 1 FROM shops s JOIN users u ON u.id=s.owner_user_id
          WHERE s.id=o.shop_id AND s.owner_user_id=$2 AND s.status='ACTIVE' AND u.status='ACTIVE')
      RETURNING o.id,o.status,o.payment_method,o.payment_status`, [req.params.orderId, req.user.userId]);
    if (!result.rowCount) return res.status(409).json({ message: 'Only a declined Pay later order can switch to Pay now.' });
    return res.json({ message: 'Order switched to Pay now. Continue to My orders to review payment.', order: result.rows[0] });
  } catch {
    return res.status(500).json({ message: 'Unable to change payment choice' });
  }
}

module.exports = { declinePayLater, switchToPayNow };
