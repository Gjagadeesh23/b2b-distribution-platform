const pool = require('../config/db');

async function getProductSales(req, res) {
  const { start_date: startDate, end_date: endDate, product_id: productId } = req.query;
  const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  if (!validDate(startDate) || !validDate(endDate)) {
    return res.status(400).json({ message: 'Provide valid start and end dates' });
  }
  if (productId !== undefined && (typeof productId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId))) {
    return res.status(400).json({ message: 'Invalid product ID' });
  }
  const days = (Date.parse(endDate) - Date.parse(startDate)) / 86400000 + 1;
  if (days < 1 || days > 366) {
    return res.status(400).json({ message: 'Choose a date range between 1 and 366 days' });
  }
  try {
    const dealer = await pool.query(`SELECT d.id FROM dealers d JOIN users u ON u.id=d.owner_user_id
      WHERE d.owner_user_id=$1 AND d.verification_status='VERIFIED' AND u.status='ACTIVE'`, [req.user.userId]);
    if (!dealer.rows.length) return res.status(403).json({ message: 'Verified dealer account required' });
    const result = await pool.query(
      `SELECT i.dealer_product_id AS product_id, i.product_name, i.brand, i.unit, i.pack_size,
        SUM(i.quantity) AS quantity, SUM(i.line_total) AS sales_value,
        COUNT(DISTINCT o.id)::integer AS order_count
       FROM orders o
       JOIN order_items i ON i.order_id=o.id
       WHERE o.dealer_id=$1 AND ($4::uuid IS NULL OR i.dealer_product_id=$4) AND o.status IN ('DELIVERED','COMPLETED') AND i.status='DELIVERED'
         AND COALESCE(o.completed_at, (SELECT MAX(d.delivered_at) FROM deliveries d WHERE d.order_id=o.id AND d.status='DELIVERED'), o.created_at)
           >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')
         AND COALESCE(o.completed_at, (SELECT MAX(d.delivered_at) FROM deliveries d WHERE d.order_id=o.id AND d.status='DELIVERED'), o.created_at)
           < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
       GROUP BY i.dealer_product_id, i.product_name, i.brand, i.unit, i.pack_size
       ORDER BY sales_value DESC, i.product_name, i.dealer_product_id`,
      [dealer.rows[0].id, startDate, endDate, productId || null]
    );
    const products = result.rows.map(row => ({ ...row, quantity: Number(row.quantity), sales_value: Number(row.sales_value) }));
    let dailySales = [];
    let shopSales = [];
    if (productId) {
      const salesQuery = `WITH sold AS (
        SELECT o.id AS order_id, o.shop_id, i.quantity, i.line_total,
          COALESCE(o.completed_at,
            (SELECT MAX(d.delivered_at) FROM deliveries d WHERE d.order_id=o.id AND d.status='DELIVERED'),
            o.created_at) AS sold_at
        FROM orders o JOIN order_items i ON i.order_id=o.id
        WHERE o.dealer_id=$1 AND i.dealer_product_id=$4
          AND o.status IN ('DELIVERED','COMPLETED') AND i.status='DELIVERED'
      ), filtered AS (
        SELECT * FROM sold
        WHERE sold_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')
          AND sold_at < (($3::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata')
      )`;
      const params = [dealer.rows[0].id, startDate, endDate, productId];
      const daily = await pool.query(salesQuery + `, buckets AS (
        SELECT generate_series($2::date::timestamp, $3::date::timestamp + INTERVAL '1 day' - $5::interval, $5::interval) AS bucket
      )
      SELECT TO_CHAR(b.bucket, $6) AS name, COALESCE(SUM(f.line_total),0) AS value,
        COALESCE(SUM(f.quantity),0) AS quantity
      FROM buckets b LEFT JOIN filtered f
        ON f.sold_at >= (b.bucket AT TIME ZONE 'Asia/Kolkata')
        AND f.sold_at < ((b.bucket + $5::interval) AT TIME ZONE 'Asia/Kolkata')
      GROUP BY b.bucket ORDER BY b.bucket`, [...params, days === 1 ? '1 hour' : '1 day', days === 1 ? 'HH24:MI' : 'DD Mon YYYY']);
      const shops = await pool.query(salesQuery + `
        SELECT f.shop_id, COALESCE(s.shop_name,'Shop unavailable') AS name,
          SUM(f.line_total) AS value, SUM(f.quantity) AS quantity,
          COUNT(DISTINCT f.order_id)::integer AS order_count
        FROM filtered f LEFT JOIN shops s ON s.id=f.shop_id
        GROUP BY f.shop_id,s.shop_name ORDER BY value DESC,f.shop_id`, params);
      dailySales = daily.rows.map(row => ({ ...row, value: Number(row.value), quantity: Number(row.quantity) }));
      shopSales = shops.rows.map(row => ({ ...row, value: Number(row.value), quantity: Number(row.quantity) }));
    }
    return res.json({ products, daily_sales: dailySales, shop_sales: shopSales, start_date: startDate, end_date: endDate });
  } catch {
    return res.status(500).json({ message: 'Unable to load product sales' });
  }
}

module.exports = { getProductSales };
