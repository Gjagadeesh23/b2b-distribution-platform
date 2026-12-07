const pool = require("../config/db");

/*
|--------------------------------------------------------------------------
| Sales Report
|--------------------------------------------------------------------------
*/

const getSalesReport = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    let dateCondition = "";
    const params = [];

    if (startDate) {
      params.push(startDate);
      dateCondition += ` AND o.created_at >= $${params.length}`;
    }

    if (endDate) {
      params.push(endDate);
      dateCondition += ` AND o.created_at < ($${params.length}::date + INTERVAL '1 day')`;
    }

    /*
    |--------------------------------------------------------------------------
    | Overall Sales Summary
    |--------------------------------------------------------------------------
    */

    const summaryQuery = `
      SELECT
        COUNT(*)::int AS total_orders,
        COALESCE(SUM(o.subtotal), 0)::numeric(12,2) AS subtotal,
        COALESCE(SUM(o.discount_amount), 0)::numeric(12,2) AS total_discount,
        COALESCE(SUM(o.tax_amount), 0)::numeric(12,2) AS total_tax,
        COALESCE(SUM(o.total_amount), 0)::numeric(12,2) AS total_sales
      FROM orders o
      WHERE o.status = 'DELIVERED'
      ${dateCondition}
    `;

    const summaryResult = await pool.query(summaryQuery, params);

    /*
    |--------------------------------------------------------------------------
    | Payment Summary
    |--------------------------------------------------------------------------
    */

    const paymentQuery = `
      SELECT
        COALESCE(o.payment_method, 'UNKNOWN') AS payment_method,
        COUNT(*)::int AS order_count,
        COALESCE(SUM(o.total_amount), 0)::numeric(12,2) AS amount
      FROM orders o
      WHERE o.status = 'DELIVERED'
      ${dateCondition}
      GROUP BY o.payment_method
      ORDER BY amount DESC
    `;

    const paymentResult = await pool.query(paymentQuery, params);

    /*
    |--------------------------------------------------------------------------
    | Response
    |--------------------------------------------------------------------------
    */

    res.status(200).json({
      message: "Sales report retrieved successfully",

      filters: {
        startDate: startDate || null,
        endDate: endDate || null
      },

      summary: summaryResult.rows[0],

      payment_summary: paymentResult.rows
    });

  } catch (error) {
    console.error("Sales report error:", error);

    res.status(500).json({
      message: "Failed to retrieve sales report",
      error: error.message
    });
  }
};

// ============================================================
// DASHBOARD SUMMARY
// ============================================================
// GET /api/reports/dashboard
//
// Optional query parameters:
// ?startDate=2026-09-01&endDate=2026-09-30
// ============================================================

const getDashboardSummary = async (req, res) => {
  try {
    const { startDate = null, endDate = null } = req.query;

    let dateCondition = "";
    const params = [];

    if (startDate) {
      params.push(startDate);
      dateCondition += ` AND o.created_at >= $${params.length}::date`;
    }

    if (endDate) {
      params.push(endDate);
      dateCondition += ` AND o.created_at < ($${params.length}::date + INTERVAL '1 day')`;
    }

    // --------------------------------------------------------
    // 1. OVERALL ORDER + SALES SUMMARY
    // --------------------------------------------------------

    const summaryQuery = `
      SELECT
        COUNT(*) AS total_orders,

        COUNT(*) FILTER (
          WHERE o.status = 'PLACED'
        ) AS placed_orders,

        COUNT(*) FILTER (
          WHERE o.status = 'CONFIRMED'
        ) AS confirmed_orders,

        COUNT(*) FILTER (
          WHERE o.status = 'DELIVERED'
        ) AS delivered_orders,

        COUNT(*) FILTER (
          WHERE o.status = 'CANCELLED'
        ) AS cancelled_orders,

        COALESCE(SUM(o.subtotal), 0) AS subtotal,

        COALESCE(SUM(o.discount_amount), 0) AS total_discount,

        COALESCE(SUM(o.tax_amount), 0) AS total_tax,

        COALESCE(SUM(o.total_amount), 0) AS total_sales

      FROM orders o
      WHERE 1 = 1
      ${dateCondition}
    `;

    const summaryResult = await pool.query(
      summaryQuery,
      params
    );

    // --------------------------------------------------------
    // 2. PAYMENT SUMMARY
    // --------------------------------------------------------

    const paymentSummaryQuery = `
      SELECT
        COALESCE(o.payment_method, 'UNKNOWN') AS payment_method,

        COUNT(*) AS order_count,

        COALESCE(SUM(o.total_amount), 0) AS amount

      FROM orders o
      WHERE 1 = 1
      ${dateCondition}

      GROUP BY o.payment_method

      ORDER BY amount DESC
    `;

    const paymentSummaryResult = await pool.query(
      paymentSummaryQuery,
      params
    );

    // --------------------------------------------------------
    // 3. PAYMENT STATUS SUMMARY
    // --------------------------------------------------------

    const paymentStatusQuery = `
      SELECT
        COALESCE(o.payment_status, 'UNKNOWN') AS payment_status,

        COUNT(*) AS order_count,

        COALESCE(SUM(o.total_amount), 0) AS amount

      FROM orders o
      WHERE 1 = 1
      ${dateCondition}

      GROUP BY o.payment_status

      ORDER BY amount DESC
    `;

    const paymentStatusResult = await pool.query(
      paymentStatusQuery,
      params
    );

    // --------------------------------------------------------
    // 4. DAILY SALES TREND
    // --------------------------------------------------------

    const salesTrendQuery = `
      SELECT
        DATE(o.created_at) AS date,

        COUNT(*) AS order_count,

        COALESCE(SUM(o.total_amount), 0) AS total_sales

      FROM orders o

      WHERE 1 = 1
      ${dateCondition}

      GROUP BY DATE(o.created_at)

      ORDER BY date ASC
    `;

    const salesTrendResult = await pool.query(
      salesTrendQuery,
      params
    );

    // --------------------------------------------------------
    // 5. RESPONSE
    // --------------------------------------------------------

    return res.status(200).json({
      message: "Dashboard summary retrieved successfully",

      filters: {
        startDate,
        endDate
      },

      summary: summaryResult.rows[0],

      payment_summary: paymentSummaryResult.rows,

      payment_status_summary:
        paymentStatusResult.rows,

      sales_trend:
        salesTrendResult.rows
    });

  } catch (error) {

    console.error(
      "getDashboardSummary error:",
      error
    );

    return res.status(500).json({
      message: "Failed to retrieve dashboard summary",
      error: error.message
    });
  }
};

// ============================================================
// PRODUCT SALES REPORT
// ============================================================
// GET /api/reports/product-sales
//
// Optional:
// ?startDate=2026-09-01&endDate=2026-09-30
// ============================================================

const getProductSalesReport = async (req, res) => {
  try {
    const { startDate = null, endDate = null } = req.query;

    let dateCondition = "";
    const params = [];

    if (startDate) {
      params.push(startDate);

      dateCondition += `
        AND o.created_at >= $${params.length}::date
      `;
    }

    if (endDate) {
      params.push(endDate);

      dateCondition += `
        AND o.created_at < ($${params.length}::date + INTERVAL '1 day')
      `;
    }

    const query = `
      SELECT
        oi.dealer_product_id,

        oi.product_name,

        oi.brand,

        COUNT(DISTINCT oi.order_id)::int AS order_count,

        COALESCE(
          SUM(oi.quantity),
          0
        ) AS total_quantity,

        COALESCE(
          SUM(oi.line_total),
          0
        )::numeric(12,2) AS total_sales

      FROM order_items oi

      INNER JOIN orders o
        ON o.id = oi.order_id

      WHERE o.status = 'DELIVERED'

      ${dateCondition}

      GROUP BY
        oi.dealer_product_id,
        oi.product_name,
        oi.brand

      ORDER BY total_sales DESC
    `;

    const result = await pool.query(query, params);

    return res.status(200).json({
      message: "Product sales report retrieved successfully",

      filters: {
        startDate,
        endDate
      },

      products: result.rows
    });

  } catch (error) {

    console.error(
      "Product sales report error:",
      error
    );

    return res.status(500).json({
      message: "Failed to retrieve product sales report",
      error: error.message
    });
  }
};

// ============================================================
// CATEGORY SALES REPORT
// ============================================================
// GET /api/reports/category-sales
//
// Optional:
// ?startDate=2026-09-01&endDate=2026-09-30
// ============================================================

const getCategorySalesReport = async (req, res) => {
  try {
    const { startDate = null, endDate = null } = req.query;

    let dateCondition = "";
    const params = [];

    if (startDate) {
      params.push(startDate);

      dateCondition += `
        AND o.created_at >= $${params.length}::date
      `;
    }

    if (endDate) {
      params.push(endDate);

      dateCondition += `
        AND o.created_at < ($${params.length}::date + INTERVAL '1 day')
      `;
    }

    const query = `
      SELECT
        c.id AS category_id,

        c.name AS category_name,

        COUNT(DISTINCT oi.order_id)::int AS order_count,

        COALESCE(
          SUM(oi.quantity),
          0
        ) AS total_quantity,

        COALESCE(
          SUM(oi.line_total),
          0
        )::numeric(12,2) AS total_sales

      FROM order_items oi

      INNER JOIN orders o
        ON o.id = oi.order_id

      INNER JOIN dealer_products dp
        ON dp.id = oi.dealer_product_id

      INNER JOIN products p
        ON p.id = dp.product_id

      INNER JOIN categories c
        ON c.id = p.category_id

      WHERE o.status = 'DELIVERED'

      ${dateCondition}

      GROUP BY
        c.id,
        c.name

      ORDER BY total_sales DESC
    `;

    const result = await pool.query(query, params);

    return res.status(200).json({
      message: "Category sales report retrieved successfully",

      filters: {
        startDate,
        endDate
      },

      categories: result.rows
    });

  } catch (error) {

    console.error(
      "Category sales report error:",
      error
    );

    return res.status(500).json({
      message: "Failed to retrieve category sales report",
      error: error.message
    });
  }
};

/*
|--------------------------------------------------------------------------
| Dealer Sales Report
|--------------------------------------------------------------------------
| GET /api/reports/dealers
|
| Optional:
| ?startDate=2026-09-01&endDate=2026-09-30
|--------------------------------------------------------------------------
*/

const getDealerSalesReport = async (req, res) => {
  try {
    const { startDate = null, endDate = null } = req.query;

    let dateCondition = "";
    const params = [];

    if (startDate) {
      params.push(startDate);
      dateCondition += ` AND o.created_at >= $${params.length}::date`;
    }

    if (endDate) {
      params.push(endDate);
      dateCondition += ` AND o.created_at < ($${params.length}::date + INTERVAL '1 day')`;
    }

    const query = `
      SELECT
        o.dealer_id,

        COUNT(*) AS order_count,

        COUNT(*) FILTER (
          WHERE o.status = 'DELIVERED'
        ) AS delivered_orders,

        COUNT(*) FILTER (
          WHERE o.status = 'CANCELLED'
        ) AS cancelled_orders,

        COALESCE(SUM(o.subtotal), 0) AS subtotal,

        COALESCE(SUM(o.discount_amount), 0) AS total_discount,

        COALESCE(SUM(o.tax_amount), 0) AS total_tax,

        COALESCE(SUM(o.total_amount), 0) AS total_sales

      FROM orders o

      WHERE 1 = 1
      ${dateCondition}

      GROUP BY o.dealer_id

      ORDER BY total_sales DESC
    `;

    const result = await pool.query(query, params);

    return res.status(200).json({
      message: "Dealer sales report retrieved successfully",

      filters: {
        startDate,
        endDate
      },

      dealers: result.rows
    });

  } catch (error) {

    console.error(
      "Dealer sales report error:",
      error
    );

    return res.status(500).json({
      message: "Failed to retrieve dealer sales report",
      error: error.message
    });
  }
};

/*
|--------------------------------------------------------------------------
| Shop Sales Report
|--------------------------------------------------------------------------
| GET /api/reports/shops
|
| Optional:
| ?startDate=2026-09-01&endDate=2026-09-30
|--------------------------------------------------------------------------
*/

const getShopSalesReport = async (req, res) => {
  try {
    const { startDate = null, endDate = null } = req.query;

    let dateCondition = "";
    const params = [];

    if (startDate) {
      params.push(startDate);
      dateCondition += ` AND o.created_at >= $${params.length}::date`;
    }

    if (endDate) {
      params.push(endDate);
      dateCondition += ` AND o.created_at < ($${params.length}::date + INTERVAL '1 day')`;
    }

    const query = `
      SELECT
        s.id AS shop_id,
        s.shop_name,
        s.phone,

        COUNT(o.id) AS order_count,

        COUNT(o.id) FILTER (
          WHERE o.status = 'DELIVERED'
        ) AS delivered_orders,

        COUNT(o.id) FILTER (
          WHERE o.status = 'CANCELLED'
        ) AS cancelled_orders,

        COALESCE(SUM(o.subtotal), 0) AS subtotal,

        COALESCE(SUM(o.discount_amount), 0) AS total_discount,

        COALESCE(SUM(o.tax_amount), 0) AS total_tax,

        COALESCE(SUM(o.total_amount), 0) AS total_sales

      FROM shops s

      LEFT JOIN orders o
        ON o.shop_id = s.id
        ${dateCondition}

      GROUP BY
        s.id,
        s.shop_name,
        s.phone

      ORDER BY total_sales DESC
    `;

    const result = await pool.query(query, params);

    return res.status(200).json({
      message: "Shop sales report retrieved successfully",

      filters: {
        startDate,
        endDate
      },

      shops: result.rows
    });

  } catch (error) {

    console.error(
      "Shop sales report error:",
      error
    );

    return res.status(500).json({
      message: "Failed to retrieve shop sales report",
      error: error.message
    });
  }
};

// ============================================================
// INVOICE SALES REPORT
// ============================================================
// GET /api/reports/invoices
//
// Optional:
// ?startDate=2026-09-01&endDate=2026-09-30
// ============================================================

const getInvoiceReport = async (req, res) => {
  try {
    const { startDate = null, endDate = null } = req.query;

    let dateCondition = "";
    const params = [];

    if (startDate) {
      params.push(startDate);
      dateCondition += `
        AND i.created_at >= $${params.length}::date
      `;
    }

    if (endDate) {
      params.push(endDate);
      dateCondition += `
        AND i.created_at < ($${params.length}::date + INTERVAL '1 day')
      `;
    }

    // --------------------------------------------------------
    // 1. INVOICE SUMMARY
    // --------------------------------------------------------

    const summaryQuery = `
      SELECT
        COUNT(*) AS total_invoices,

        COUNT(*) FILTER (
          WHERE i.invoice_status = 'ISSUED'
        ) AS issued_invoices,

        COUNT(*) FILTER (
          WHERE i.invoice_status = 'CANCELLED'
        ) AS cancelled_invoices,

        COALESCE(
          SUM(i.subtotal),
          0
        ) AS subtotal,

        COALESCE(
          SUM(i.discount_amount),
          0
        ) AS total_discount,

        COALESCE(
          SUM(i.total_tax_amount),
          0
        ) AS total_tax,

        COALESCE(
          SUM(i.total_amount),
          0
        ) AS total_invoice_value

      FROM invoices i
      WHERE 1 = 1
      ${dateCondition}
    `;

    const summaryResult = await pool.query(
      summaryQuery,
      params
    );

    // --------------------------------------------------------
    // 2. INVOICE STATUS SUMMARY
    // --------------------------------------------------------

    const statusQuery = `
      SELECT
        COALESCE(i.invoice_status, 'UNKNOWN') AS invoice_status,

        COUNT(*) AS invoice_count,

        COALESCE(
          SUM(i.total_amount),
          0
        ) AS amount

      FROM invoices i
      WHERE 1 = 1
      ${dateCondition}

      GROUP BY i.invoice_status

      ORDER BY amount DESC
    `;

    const statusResult = await pool.query(
      statusQuery,
      params
    );

    // --------------------------------------------------------
    // 3. RESPONSE
    // --------------------------------------------------------

    return res.status(200).json({
      message: "Invoice report retrieved successfully",

      filters: {
        startDate,
        endDate
      },

      summary: summaryResult.rows[0],

      invoice_status_summary:
        statusResult.rows
    });

  } catch (error) {

    console.error(
      "getInvoiceReport error:",
      error
    );

    return res.status(500).json({
      message: "Failed to retrieve invoice report",
      error: error.message
    });
  }
};


module.exports = {
  getSalesReport,
  getDashboardSummary,
  getProductSalesReport,
  getCategorySalesReport,
  getDealerSalesReport,
  getShopSalesReport,
  getInvoiceReport
};