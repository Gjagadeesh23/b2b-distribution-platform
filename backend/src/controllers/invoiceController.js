const pool = require("../config/db");
const crypto = require("crypto");

// ============================================================
// CREATE INVOICE FOR A DELIVERED ORDER
// POST /api/invoices/order/:orderId
// ============================================================
const createInvoiceForOrder = async (req, res) => {
    const { orderId } = req.params;

    const client = await pool.connect();

    try {
        await client.query("BEGIN");
        // Serialize invoice creation for the same order, including repeated downloads.
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [orderId]);

        // ----------------------------------------------------
        // 1. Check whether invoice already exists
        // ----------------------------------------------------
        const existingInvoice = await client.query(
            `
            SELECT *
            FROM invoices
            WHERE order_id = $1
            `,
            [orderId]
        );

        if (existingInvoice.rows.length > 0) {
            await client.query("ROLLBACK");

            return res.status(200).json({
                message: "Invoice already exists for this order",
                invoice: existingInvoice.rows[0]
            });
        }

        // ----------------------------------------------------
        // 2. Get order + dealer + shop
        // ----------------------------------------------------
        const orderResult = await client.query(
            `
            SELECT
                o.id,
                o.order_number,
                o.shop_id,
                o.dealer_id,
                o.status,
                o.subtotal,
                o.discount_amount,
                o.tax_amount,
                o.total_amount,

                d.business_name AS dealer_business_name,
                d.gst_number AS dealer_gst_number,
                d.state AS dealer_state,

                s.shop_name,
                s.gst_number AS shop_gst_number,
                s.state AS shop_state

            FROM orders o

            JOIN dealers d
                ON d.id = o.dealer_id

            JOIN shops s
                ON s.id = o.shop_id

            WHERE o.id = $1
            FOR UPDATE
            `,
            [orderId]
        );

        if (orderResult.rows.length === 0) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                message: "Order not found"
            });
        }

        const order = orderResult.rows[0];

        // ----------------------------------------------------
        // 3. Invoice only after delivery
        // ----------------------------------------------------
        if (order.status !== "DELIVERED") {
            await client.query("ROLLBACK");

            return res.status(400).json({
                message: "Invoice can only be created for a delivered order",
                current_status: order.status
            });
        }

        // ----------------------------------------------------
        // 4. Get order items
        // ----------------------------------------------------
        const itemsResult = await client.query(
            `
            SELECT
                id,
                product_name,
                brand,
                unit,
                pack_size,
                quantity,
                unit_price,
                discount_amount,
                gst_rate,
                tax_amount,
                line_total,
                status

            FROM order_items

            WHERE order_id = $1

            ORDER BY created_at
            `,
            [orderId]
        );

        if (itemsResult.rows.length === 0) {
            await client.query("ROLLBACK");

            return res.status(400).json({
                message: "Cannot create invoice because order has no items"
            });
        }

        // ----------------------------------------------------
        // 5. Determine GST type
        // ----------------------------------------------------
        const dealerState = (order.dealer_state || "").trim().toLowerCase();
        const shopState = (order.shop_state || "").trim().toLowerCase();

        const isSameState =
            dealerState !== "" &&
            shopState !== "" &&
            dealerState === shopState;

        // ----------------------------------------------------
        // 6. Generate invoice number
        // ----------------------------------------------------
        const invoiceNumber =
            `INV-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

        // ----------------------------------------------------
        // 7. Calculate invoice totals
        // ----------------------------------------------------
        let subtotal = 0;
        let discountAmount = 0;
        let taxableAmount = 0;

        let cgstAmount = 0;
        let sgstAmount = 0;
        let igstAmount = 0;

        const calculatedItems = [];

        for (const item of itemsResult.rows) {

            const quantity = Number(item.quantity) || 0;
            const unitPrice = Number(item.unit_price) || 0;
            const discount = Number(item.discount_amount) || 0;
            const gstRate = Number(item.gst_rate) || 0;

            const grossAmount = quantity * unitPrice;

            const itemTaxableAmount =
                Math.max(grossAmount - discount, 0);

            const itemTax =
                itemTaxableAmount * gstRate / 100;

            let itemCgst = 0;
            let itemSgst = 0;
            let itemIgst = 0;

            if (isSameState) {
                itemCgst = itemTax / 2;
                itemSgst = itemTax / 2;
            } else {
                itemIgst = itemTax;
            }

            const itemLineTotal =
                itemTaxableAmount + itemTax;

            subtotal += grossAmount;
            discountAmount += discount;
            taxableAmount += itemTaxableAmount;

            cgstAmount += itemCgst;
            sgstAmount += itemSgst;
            igstAmount += itemIgst;

            calculatedItems.push({
                ...item,
                taxableAmount: itemTaxableAmount,
                cgstAmount: itemCgst,
                sgstAmount: itemSgst,
                igstAmount: itemIgst,
                taxAmount: itemTax,
                lineTotal: itemLineTotal
            });
        }

        const totalTaxAmount =
            cgstAmount +
            sgstAmount +
            igstAmount;

        const totalAmount =
            taxableAmount +
            totalTaxAmount;

        // ----------------------------------------------------
        // 8. Create invoice header
        // ----------------------------------------------------
        const invoiceResult = await client.query(
            `
            INSERT INTO invoices (
                invoice_number,
                order_id,
                dealer_id,
                shop_id,

                dealer_business_name,
                dealer_gst_number,

                shop_name,
                shop_gst_number,

                subtotal,
                discount_amount,
                taxable_amount,

                cgst_amount,
                sgst_amount,
                igst_amount,

                total_tax_amount,
                total_amount,

                invoice_status,
                issued_at,
                created_at,
                updated_at
            )

            VALUES (
                $1,
                $2,
                $3,
                $4,

                $5,
                $6,

                $7,
                $8,

                $9,
                $10,
                $11,

                $12,
                $13,
                $14,

                $15,
                $16,

                'ISSUED',
                NOW(),
                NOW(),
                NOW()
            )

            RETURNING *
            `,
            [
                invoiceNumber,
                order.id,
                order.dealer_id,
                order.shop_id,

                order.dealer_business_name,
                order.dealer_gst_number,

                order.shop_name,
                order.shop_gst_number,

                subtotal.toFixed(2),
                discountAmount.toFixed(2),
                taxableAmount.toFixed(2),

                cgstAmount.toFixed(2),
                sgstAmount.toFixed(2),
                igstAmount.toFixed(2),

                totalTaxAmount.toFixed(2),
                totalAmount.toFixed(2)
            ]
        );

        const invoice = invoiceResult.rows[0];

        // ----------------------------------------------------
        // 9. Insert invoice items
        // ----------------------------------------------------
        for (const item of calculatedItems) {

            await client.query(
                `
                INSERT INTO invoice_items (
                    invoice_id,
                    order_item_id,

                    product_name,
                    brand,
                    unit,
                    pack_size,

                    quantity,
                    unit_price,
                    discount_amount,

                    gst_rate,

                    taxable_amount,

                    cgst_amount,
                    sgst_amount,
                    igst_amount,

                    tax_amount,
                    line_total,

                    created_at
                )

                VALUES (
                    $1,
                    $2,

                    $3,
                    $4,
                    $5,
                    $6,

                    $7,
                    $8,
                    $9,

                    $10,

                    $11,

                    $12,
                    $13,
                    $14,

                    $15,
                    $16,

                    NOW()
                )
                `,
                [
                    invoice.id,
                    item.id,

                    item.product_name,
                    item.brand,
                    item.unit,
                    item.pack_size,

                    item.quantity,
                    item.unit_price,
                    item.discount_amount,

                    item.gst_rate,

                    item.taxableAmount,

                    item.cgstAmount,
                    item.sgstAmount,
                    item.igstAmount,

                    item.taxAmount,
                    item.lineTotal
                ]
            );
        }

        await client.query("COMMIT");

        return res.status(201).json({
            message: "Invoice created successfully",

            invoice: {
                ...invoice,

                gst_type: isSameState ? "CGST + SGST" : "IGST"
            },

            items: calculatedItems.map(item => ({
                order_item_id: item.id,
                product_name: item.product_name,
                brand: item.brand,
                unit: item.unit,
                pack_size: item.pack_size,
                quantity: item.quantity,
                unit_price: item.unit_price,
                discount_amount: item.discount_amount,
                gst_rate: item.gst_rate,
                taxable_amount: item.taxableAmount.toFixed(2),
                cgst_amount: item.cgstAmount.toFixed(2),
                sgst_amount: item.sgstAmount.toFixed(2),
                igst_amount: item.igstAmount.toFixed(2),
                tax_amount: item.taxAmount.toFixed(2),
                line_total: item.lineTotal.toFixed(2)
            }))
        });

    } catch (error) {

        await client.query("ROLLBACK");

        console.error("Create invoice error:", error);

        return res.status(500).json({
            message: "Failed to create invoice",
            error: error.message
        });

    } finally {
        client.release();
    }
};

// ============================================================
// GET COMPLETE INVOICE
// ============================================================

const getInvoiceById = async (req, res) => {
    const client = await pool.connect();

    try {
        const { invoiceId } = req.params;

        if (!invoiceId) {
            return res.status(400).json({
                message: "invoiceId is required"
            });
        }

        // --------------------------------------------------------
        // 1. Get invoice header
        // --------------------------------------------------------

        const invoiceResult = await client.query(
            `
            SELECT
                id,
                invoice_number,
                order_id,
                dealer_id,
                shop_id,
                dealer_business_name,
                dealer_gst_number,
                shop_name,
                shop_gst_number,
                subtotal,
                discount_amount,
                taxable_amount,
                cgst_amount,
                sgst_amount,
                igst_amount,
                total_tax_amount,
                total_amount,
                invoice_status,
                issued_at,
                created_at,
                updated_at
            FROM invoices
            WHERE id = $1
            `,
            [invoiceId]
        );

        if (invoiceResult.rows.length === 0) {
            return res.status(404).json({
                message: "Invoice not found"
            });
        }

        const invoice = invoiceResult.rows[0];

        // --------------------------------------------------------
        // 2. Get invoice items
        // --------------------------------------------------------

        const itemsResult = await client.query(
            `
            SELECT
                id,
                invoice_id,
                order_item_id,
                product_name,
                brand,
                unit,
                pack_size,
                quantity,
                unit_price,
                discount_amount,
                gst_rate,
                taxable_amount,
                cgst_amount,
                sgst_amount,
                igst_amount,
                tax_amount,
                line_total,
                created_at
            FROM invoice_items
            WHERE invoice_id = $1
            ORDER BY created_at ASC
            `,
            [invoiceId]
        );

        // --------------------------------------------------------
        // 3. Return invoice + items
        // --------------------------------------------------------

        return res.status(200).json({
            message: "Invoice retrieved successfully",

            invoice: {
                ...invoice,
                items: itemsResult.rows
            }
        });

    } catch (error) {

        console.error("Get Invoice Error:", error);

        return res.status(500).json({
            message: "Internal server error",
            error: error.message
        });

    } finally {
        client.release();
    }
};


// ============================================================
// GENERATE INVOICE PDF
// ============================================================

const generateInvoicePdf = async (req, res) => {
    const client = await pool.connect();

    try {
        const { invoiceId } = req.params;

        if (!invoiceId) {
            return res.status(400).json({
                message: "invoiceId is required"
            });
        }

        // --------------------------------------------------------
        // 1. Get invoice
        // --------------------------------------------------------

        const invoiceResult = await client.query(
            `
            SELECT
                id,
                invoice_number,
                order_id,
                dealer_business_name,
                dealer_gst_number,
                shop_name,
                shop_gst_number,
                subtotal,
                discount_amount,
                taxable_amount,
                cgst_amount,
                sgst_amount,
                igst_amount,
                total_tax_amount,
                total_amount,
                invoice_status,
                issued_at
            FROM invoices
            WHERE id = $1
            `,
            [invoiceId]
        );

        if (invoiceResult.rows.length === 0) {
            return res.status(404).json({
                message: "Invoice not found"
            });
        }

        const invoice = invoiceResult.rows[0];

        // --------------------------------------------------------
        // 2. Get invoice items
        // --------------------------------------------------------

        const itemsResult = await client.query(
            `
            SELECT
                product_name,
                brand,
                unit,
                pack_size,
                quantity,
                unit_price,
                discount_amount,
                gst_rate,
                taxable_amount,
                cgst_amount,
                sgst_amount,
                igst_amount,
                tax_amount,
                line_total
            FROM invoice_items
            WHERE invoice_id = $1
            ORDER BY created_at ASC
            `,
            [invoiceId]
        );

        // --------------------------------------------------------
        // 3. Create PDF
        // --------------------------------------------------------

        const orderResult = await client.query('SELECT order_number FROM orders WHERE id = $1', [invoice.order_id]);
        const safeNumber = String(invoice.invoice_number).replace(/[^a-zA-Z0-9-_]/g, '_');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'attachment; filename="' + safeNumber + '.pdf"');
        require('../utils/invoicePdf').renderInvoice({...invoice, order_number:orderResult.rows[0]?.order_number}, itemsResult.rows, res);

    } catch (error) {

        console.error("Generate Invoice PDF Error:", error);

        if (!res.headersSent) {
            return res.status(500).json({
                message: "Failed to generate invoice PDF",
                error: error.message
            });
        }

    } finally {
        client.release();
    }
};


// ============================================================
// GET INVOICE BY ID
// GET /api/invoices/:invoiceId
// ============================================================
// ============================================================
// GET INVOICE BY ORDER ID
// GET /api/invoices/order/:orderId
// ============================================================
const getInvoiceByOrderId = async (req, res) => {
    const { orderId } = req.params;

    try {

        const invoiceResult = await pool.query(
            `
            SELECT *
            FROM invoices
            WHERE order_id = $1
            `,
            [orderId]
        );

        if (invoiceResult.rows.length === 0) {
            return res.status(404).json({
                message: "Invoice not found for this order"
            });
        }

        const invoice = invoiceResult.rows[0];

        const itemsResult = await pool.query(
            `
            SELECT *
            FROM invoice_items
            WHERE invoice_id = $1
            ORDER BY created_at
            `,
            [invoice.id]
        );

        return res.status(200).json({
            invoice,
            items: itemsResult.rows
        });

    } catch (error) {

        console.error("Get invoice by order error:", error);

        return res.status(500).json({
            message: "Failed to get invoice",
            error: error.message
        });
    }
};


module.exports = {
    createInvoiceForOrder,
    getInvoiceById,
    getInvoiceByOrderId,
    generateInvoicePdf
};