// Credit approved for undelivered orders reserves capacity until delivery posts the debt.
async function checkAvailableCredit(client, dealerId, shopId, amount, excludeOrderId = null) {
  const result = await client.query(`
    SELECT ca.id, ca.current_balance, ca.status AS account_status, ds.credit_limit, ds.status AS relationship_status
    FROM credit_accounts ca JOIN dealer_shopkeepers ds ON ds.id=ca.dealer_shopkeeper_id
    WHERE ds.dealer_id=$1 AND ds.shop_id=$2 FOR UPDATE OF ca,ds`, [dealerId, shopId]);
  const account = result.rows[0];
  if (!account) return { message: 'No credit account found for this dealer and shopkeeper.' };
  if (account.account_status !== 'ACTIVE' || account.relationship_status !== 'ACTIVE') {
    return { message: 'An active distributor relationship and credit account are required for Pay later.' };
  }
  const commitments = await client.query(`
    SELECT COALESCE(SUM(total_amount),0) AS amount FROM orders
    WHERE dealer_id=$1 AND shop_id=$2 AND payment_method='CREDIT'
      AND status IN ('CONFIRMED','DELIVERY_ASSIGNED','OUT_FOR_DELIVERY','DELIVERY_ATTEMPTED','DELIVERY_FAILED')
      AND ($3::uuid IS NULL OR id<>$3)`, [dealerId, shopId, excludeOrderId]);
  const balance = Number(account.current_balance);
  const committed = Number(commitments.rows[0].amount);
  const limit = Number(account.credit_limit);
  if (![balance, committed, limit, amount].every(Number.isFinite)) return { message: 'Unable to validate the credit account amounts.' };
  if (balance + committed + amount > limit) {
    return { message: 'Credit limit exceeded. Pay now or contact the distributor.', current_balance: balance,
      approved_undelivered: committed, order_amount: amount, credit_limit: limit,
      available_credit: Math.max(0, limit - balance - committed) };
  }
  return null;
}

module.exports = { checkAvailableCredit };
