const pool = require("../config/db");
const crypto = require("crypto");
const { isValidUUID } = require("../utils/validation");


// ============================================================
// ASSIGN DELIVERY
// ============================================================

const assignDelivery = async (req, res) => {
    const { orderId, helperId } = req.body;

    // 1. Validate required fields
    if (!orderId || !helperId) {
        return res.status(400).json({
            message: "orderId and helperId are required"
        });
    }

    if (!isValidUUID(orderId)) {
        return res.status(400).json({
            message: "Invalid orderId"
        });
    }

    if (!isValidUUID(helperId)) {
        return res.status(400).json({
            message: "Invalid helperId"
        });
    }

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // 2. Lock the order to prevent concurrent assignment
        const orderResult = await client.query(
            `
            SELECT
                id,
                order_number,
                dealer_id,
                payment_method,
                status
            FROM orders
            WHERE id = $1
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

        if (order.payment_method === "CREDIT" && order.status !== "CONFIRMED") {
            await client.query("ROLLBACK");
            return res.status(400).json({ message: "The dealer must approve Pay later before assigning delivery." });
        }

        // 3. Validate order status
        if (
            order.status !== "CONFIRMED" &&
            order.status !== "PLACED"
        ) {
            await client.query("ROLLBACK");

            return res.status(400).json({
                message: `Order cannot be assigned from status ${order.status}`
            });
        }

        // 4. Lock and validate the delivery helper
        const helperResult = await client.query(
            `
            SELECT
                id,
                name,
                phone,
                dealer_id,
                status
            FROM delivery_helpers
            WHERE id = $1
            FOR UPDATE
            `,
            [helperId]
        );

        if (helperResult.rows.length === 0) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                message: "Delivery helper not found"
            });
        }

        const helper = helperResult.rows[0];

        if (helper.status !== "ACTIVE") {
            await client.query("ROLLBACK");

            return res.status(400).json({
                message: "Delivery helper is not active"
            });
        }

        // 5. Ensure the helper belongs to the order's dealer
        if (helper.dealer_id !== order.dealer_id) {
            await client.query("ROLLBACK");

            return res.status(400).json({
                message: "Delivery helper does not belong to this dealer"
            });
        }

        // 6. Check whether a delivery already exists
        const existingDelivery = await client.query(
            `
            SELECT
                id,
                status
            FROM deliveries
            WHERE order_id = $1
            `,
            [orderId]
        );

        if (existingDelivery.rows.length > 0) {
            await client.query("ROLLBACK");

            return res.status(409).json({
                message: "Delivery already exists for this order",
                delivery: existingDelivery.rows[0]
            });
        }

        // 7. Create the delivery
        const deliveryResult = await client.query(
            `
            INSERT INTO deliveries (
                order_id,
                helper_id,
                status,
                assigned_at,
                created_at,
                updated_at
            )
            VALUES ($1, $2, 'ASSIGNED', NOW(), NOW(), NOW())
            RETURNING *
            `,
            [orderId, helperId]
        );

        // 8. Update the order status
        const updatedOrderResult = await client.query(
            `
            UPDATE orders
            SET
                status = 'DELIVERY_ASSIGNED',
                updated_at = NOW()
            WHERE id = $1
            RETURNING id, order_number, status
            `,
            [orderId]
        );

        // 9. Commit both changes together
        await client.query("COMMIT");

        return res.status(201).json({
            message: "Delivery assigned successfully",
            delivery: deliveryResult.rows[0],
            order: updatedOrderResult.rows[0],
            helper: {
                id: helper.id,
                name: helper.name,
                phone: helper.phone
            }
        });

    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch (rollbackError) {
            console.error(
                "DELIVERY ASSIGNMENT ROLLBACK ERROR:",
                rollbackError
            );
        }

        // Handle the database unique constraint
        if (error.code === "23505") {
            return res.status(409).json({
                message: "Delivery already exists for this order"
            });
        }

        console.error("ASSIGN DELIVERY ERROR:", error);

        return res.status(500).json({
            message: "Internal server error"
        });

    } finally {
        client.release();
    }
};


// ============================================================
// START DELIVERY
// DELIVERY_ASSIGNED → OUT_FOR_DELIVERY
// ============================================================

const startDelivery = async (req, res) => {

    const { deliveryId } = req.params;

    if (!deliveryId) {
        return res.status(400).json({
            message: "deliveryId is required"
        });
    }

    if (!isValidUUID(deliveryId)) {
        return res.status(400).json({
            message: "Invalid deliveryId"
        });
    }

    let client;

    try {

        client = await pool.connect();

        await client.query("BEGIN");

        // --------------------------------------------------------
        // Lock delivery + order
        // --------------------------------------------------------

        const deliveryResult = await client.query(
            `
            SELECT
                d.id,
                d.order_id,
                d.helper_id,
                d.status,
                o.status AS order_status
            FROM deliveries d
            INNER JOIN orders o
                ON o.id = d.order_id
            WHERE d.id = $1
            FOR UPDATE
            `,
            [deliveryId]
        );

        if (deliveryResult.rows.length === 0) {

            await client.query("ROLLBACK");

            return res.status(404).json({
                message: "Delivery not found"
            });
        }

        const delivery = deliveryResult.rows[0];

        // --------------------------------------------------------
        // Validate delivery status
        // --------------------------------------------------------

        if (delivery.status !== "ASSIGNED") {

            await client.query("ROLLBACK");

            return res.status(400).json({
                message:
                    `Delivery cannot be started from status ${delivery.status}`,
                delivery_status: delivery.status
            });
        }

        // --------------------------------------------------------
        // Update delivery
        // --------------------------------------------------------

        const updatedDeliveryResult = await client.query(
            `
            UPDATE deliveries
            SET
                status = 'OUT_FOR_DELIVERY',
                out_for_delivery_at = NOW(),
                updated_at = NOW()
            WHERE id = $1
            RETURNING *
            `,
            [deliveryId]
        );

        // --------------------------------------------------------
        // Update order
        // --------------------------------------------------------

        const updatedOrderResult = await client.query(
            `
            UPDATE orders
            SET
                status = 'OUT_FOR_DELIVERY',
                updated_at = NOW()
            WHERE id = $1
            RETURNING *
            `,
            [delivery.order_id]
        );

        await client.query("COMMIT");

        return res.status(200).json({
            message: "Delivery started successfully",
            delivery: updatedDeliveryResult.rows[0],
            order: updatedOrderResult.rows[0]
        });

    } catch (error) {

        if (client) {
            try {
                await client.query("ROLLBACK");
            } catch (rollbackError) {
                console.error(
                    "START DELIVERY ROLLBACK ERROR:",
                    rollbackError
                );
            }
        }

        console.error("START DELIVERY ERROR:", error);

        return res.status(500).json({
            message: "Internal server error",
            error: error.message
        });

    } finally {

        if (client) {
            client.release();
        }
    }
};


// ============================================================
// DELIVERY ATTEMPT
// OUT_FOR_DELIVERY → DELIVERY_ATTEMPTED
//
// Inventory remains RESERVED.
// Inventory is consumed only after OTP verification.
// ============================================================

const deliveryAttempt = async (req, res) => {

    const { deliveryId } = req.params;

    if (!deliveryId) {
        return res.status(400).json({
            message: "deliveryId is required"
        });
    }

    if (!isValidUUID(deliveryId)) {
        return res.status(400).json({
            message: "Invalid deliveryId"
        });
    }

    let client;

    try {

        client = await pool.connect();

        await client.query("BEGIN");

        // --------------------------------------------------------
        // Lock delivery + order
        // --------------------------------------------------------

        const deliveryResult = await client.query(
            `
            SELECT
                d.id,
                d.order_id,
                d.helper_id,
                d.status,
                o.order_number,
                o.status AS order_status
            FROM deliveries d
            INNER JOIN orders o
                ON o.id = d.order_id
            WHERE d.id = $1
            FOR UPDATE
            `,
            [deliveryId]
        );

        if (deliveryResult.rows.length === 0) {

            await client.query("ROLLBACK");

            return res.status(404).json({
                message: "Delivery not found"
            });
        }

        const delivery = deliveryResult.rows[0];

        // --------------------------------------------------------
        // Validate delivery state
        // --------------------------------------------------------

        if (delivery.status !== "OUT_FOR_DELIVERY") {

            await client.query("ROLLBACK");

            return res.status(400).json({
                message: "Delivery attempt cannot be recorded",
                delivery_status: delivery.status,
                required_status: "OUT_FOR_DELIVERY"
            });
        }

        // --------------------------------------------------------
        // Validate order state
        // --------------------------------------------------------

        if (delivery.order_status !== "OUT_FOR_DELIVERY") {

            await client.query("ROLLBACK");

            return res.status(400).json({
                message: "Delivery attempt cannot be recorded",
                order_status: delivery.order_status,
                required_status: "OUT_FOR_DELIVERY"
            });
        }

        // --------------------------------------------------------
        // Update delivery
        // --------------------------------------------------------

        const updatedDeliveryResult = await client.query(
            `
            UPDATE deliveries
            SET
                status = 'DELIVERY_ATTEMPTED',
                attempted_at = NOW(),
                updated_at = NOW()
            WHERE id = $1
            RETURNING *
            `,
            [deliveryId]
        );

        // --------------------------------------------------------
        // Update order
        // --------------------------------------------------------

        const updatedOrderResult = await client.query(
            `
            UPDATE orders
            SET
                status = 'DELIVERY_ATTEMPTED',
                updated_at = NOW()
            WHERE id = $1
            RETURNING
                id,
                order_number,
                status,
                updated_at
            `,
            [delivery.order_id]
        );

        await client.query("COMMIT");

        return res.status(200).json({
            message: "Delivery attempt recorded successfully",
            order: updatedOrderResult.rows[0],
            delivery: updatedDeliveryResult.rows[0],
            next_step: "Generate delivery OTP"
        });

    } catch (error) {

        if (client) {
            try {
                await client.query("ROLLBACK");
            } catch (rollbackError) {
                console.error(
                    "DELIVERY ATTEMPT ROLLBACK ERROR:",
                    rollbackError
                );
            }
        }

        console.error("DELIVERY ATTEMPT ERROR:", error);

        return res.status(500).json({
            message: "Internal server error",
            error: error.message
        });

    } finally {

        if (client) {
            client.release();
        }
    }
};


// ============================================================
// GENERATE DELIVERY OTP
//
// OUT_FOR_DELIVERY / DELIVERY_ATTEMPTED
//          ↓
// Expire old OTP
//          ↓
// Create new OTP
//
// Everything happens in ONE transaction.
// ============================================================

const generateDeliveryOTP = async (req, res) => {

    const { deliveryId } = req.params;

    if (!deliveryId) {
        return res.status(400).json({
            message: "deliveryId is required"
        });
    }

    if (!isValidUUID(deliveryId)) {
        return res.status(400).json({
            message: "Invalid deliveryId"
        });
    }

    let client;

    try {

        client = await pool.connect();

        await client.query("BEGIN");

        // --------------------------------------------------------
        // Lock delivery
        // --------------------------------------------------------

        const deliveryResult = await client.query(
            `
            SELECT
                id,
                order_id,
                helper_id,
                status
            FROM deliveries
            WHERE id = $1
            FOR UPDATE
            `,
            [deliveryId]
        );

        if (deliveryResult.rows.length === 0) {

            await client.query("ROLLBACK");

            return res.status(404).json({
                message: "Delivery not found"
            });
        }

        const delivery = deliveryResult.rows[0];

        // --------------------------------------------------------
        // Validate delivery status
        // --------------------------------------------------------

        if (
            delivery.status !== "OUT_FOR_DELIVERY" &&
            delivery.status !== "DELIVERY_ATTEMPTED"
        ) {

            await client.query("ROLLBACK");

            return res.status(400).json({
                message:
                    "OTP can only be generated when delivery is out for delivery or delivery has been attempted",
                delivery_status: delivery.status
            });
        }

        // --------------------------------------------------------
        // Expire any existing active OTP
        //
        // IMPORTANT:
        // Use the SAME client/transaction.
        // Never use pool.query() here.
        // --------------------------------------------------------

        await client.query(
            `
            UPDATE delivery_otps
            SET
                status = 'EXPIRED',
                updated_at = NOW()
            WHERE delivery_id = $1
              AND status = 'ACTIVE'
            `,
            [deliveryId]
        );

        // --------------------------------------------------------
        // Generate secure OTP
        // --------------------------------------------------------

        const otp = crypto
            .randomInt(100000, 1000000)
            .toString();

        // --------------------------------------------------------
        // Create OTP
        // --------------------------------------------------------

        const otpResult = await client.query(
            `
            INSERT INTO delivery_otps
            (
                delivery_id,
                otp_code,
                status,
                generated_at,
                expires_at,
                verification_attempts,
                created_at,
                updated_at
            )
            VALUES
            (
                $1,
                $2,
                'ACTIVE',
                NOW(),
                NOW() + INTERVAL '10 minutes',
                0,
                NOW(),
                NOW()
            )
            RETURNING
                id,
                delivery_id,
                status,
                generated_at,
                expires_at
            `,
            [deliveryId, otp]
        );

        await client.query("COMMIT");

        return res.status(201).json({
            message: "Delivery OTP generated successfully",
            delivery_id: deliveryId,
            otp: otp,
            expires_at: otpResult.rows[0].expires_at
        });

    } catch (error) {

        if (client) {
            try {
                await client.query("ROLLBACK");
            } catch (rollbackError) {
                console.error(
                    "GENERATE OTP ROLLBACK ERROR:",
                    rollbackError
                );
            }
        }

        console.error("GENERATE OTP ERROR:", error);

        return res.status(500).json({
            message: "Internal server error",
            error: error.message
        });

    } finally {

        if (client) {
            client.release();
        }
    }
};


// ============================================================
// VERIFY DELIVERY OTP
//
// Correct OTP:
// DELIVERY_ATTEMPTED → DELIVERED
//
// Wrong OTP:
// Attempt counter increases.
//
// Expired OTP:
// Cannot be used.
//
// UPI:
// An unpaid bill remains collectible after OTP-confirmed delivery.
//
// CREDIT:
// Credit balance is updated during delivery completion.
//
// Inventory:
// RESERVED → CONSUMED
// ============================================================

const verifyDeliveryOTP = async (req, res) => {

    const { deliveryId } = req.params;
    const { otp } = req.body;

    if (!deliveryId) {
        return res.status(400).json({
            message: "deliveryId is required"
        });
    }

    if (!isValidUUID(deliveryId)) {
        return res.status(400).json({
            message: "Invalid deliveryId"
        });
    }

    if (!otp) {
        return res.status(400).json({
            message: "OTP is required"
        });
    }

    let client;

    try {

        client = await pool.connect();

        await client.query("BEGIN");

        // --------------------------------------------------------
        // 1. Get active OTP and LOCK it
        // --------------------------------------------------------

        const otpResult = await client.query(
            `
            SELECT
                id,
                delivery_id,
                otp_code,
                status,
                expires_at,
                verification_attempts
            FROM delivery_otps
            WHERE delivery_id = $1
              AND status = 'ACTIVE'
            ORDER BY generated_at DESC
            LIMIT 1
            FOR UPDATE
            `,
            [deliveryId]
        );

        if (otpResult.rows.length === 0) {

            await client.query("ROLLBACK");

            return res.status(400).json({
                message: "No active OTP found for this delivery"
            });
        }

        const otpRecord = otpResult.rows[0];

        // --------------------------------------------------------
        // 2. Check expiry
        // --------------------------------------------------------

        if (new Date(otpRecord.expires_at) < new Date()) {

            await client.query(
                `
                UPDATE delivery_otps
                SET
                    status = 'EXPIRED',
                    updated_at = NOW()
                WHERE id = $1
                `,
                [otpRecord.id]
            );

            await client.query("COMMIT");

            return res.status(400).json({
                message:
                    "OTP has expired. Please generate a new OTP."
            });
        }

        // --------------------------------------------------------
        // 3. Validate OTP
        // --------------------------------------------------------

        if (
            otp.toString().trim() !==
            otpRecord.otp_code.toString().trim()
        ) {

            const newAttemptCount =
                Number(otpRecord.verification_attempts) + 1;

            if (newAttemptCount >= 5) {

                await client.query(
                    `
                    UPDATE delivery_otps
                    SET
                        verification_attempts = $1,
                        status = 'EXPIRED',
                        updated_at = NOW()
                    WHERE id = $2
                    `,
                    [
                        newAttemptCount,
                        otpRecord.id
                    ]
                );

                await client.query("COMMIT");

                return res.status(429).json({
                    message:
                        "Maximum OTP verification attempts exceeded. Please generate a new OTP.",
                    attempts: newAttemptCount
                });
            }

            await client.query(
                `
                UPDATE delivery_otps
                SET
                    verification_attempts = $1,
                    updated_at = NOW()
                WHERE id = $2
                `,
                [
                    newAttemptCount,
                    otpRecord.id
                ]
            );

            await client.query("COMMIT");

            return res.status(400).json({
                message:
                    "Invalid OTP. Goods must not be handed over.",
                attempts_remaining:
                    5 - newAttemptCount
            });
        }

        // --------------------------------------------------------
        // 4. Get order/payment information
        // --------------------------------------------------------

        const deliveryOrderResult = await client.query(
            `
            SELECT
                o.id,
                o.order_number,
                o.shop_id,
                o.dealer_id,
                o.payment_method,
                o.payment_status,
                o.total_amount
            FROM deliveries d
            INNER JOIN orders o
                ON o.id = d.order_id
            WHERE d.id = $1
            FOR UPDATE
            `,
            [deliveryId]
        );

        if (deliveryOrderResult.rows.length === 0) {

            await client.query("ROLLBACK");

            return res.status(404).json({
                message:
                    "Order associated with this delivery was not found"
            });
        }

        const deliveryOrder =
            deliveryOrderResult.rows[0];

        // --------------------------------------------------------
        // Successful OTP verification authorizes handover. Any unpaid UPI bill
        // keeps its existing payment status for collection through Bills & dues.

        // --------------------------------------------------------
        // 5. Mark OTP VERIFIED
        //
        // IMPORTANT:
        // We use client.query(), NOT pool.query().
        //
        // The OTP row is already locked by this transaction.
        // --------------------------------------------------------

        await client.query(
            `
            UPDATE delivery_otps
            SET
                status = 'VERIFIED',
                verified_at = NOW(),
                updated_at = NOW()
            WHERE id = $1
            `,
            [otpRecord.id]
        );

        // --------------------------------------------------------
        // 6. Mark delivery DELIVERED
        // --------------------------------------------------------

        const deliveryResult = await client.query(
            `
            UPDATE deliveries
            SET
                status = 'DELIVERED',
                attempted_at = COALESCE(
                    attempted_at,
                    NOW()
                ),
                delivered_at = NOW(),
                updated_at = NOW()
            WHERE id = $1
            AND status = 'DELIVERY_ATTEMPTED'
            RETURNING *
            `,
            [deliveryId]
        );

        if (deliveryResult.rows.length === 0) {
            await client.query("ROLLBACK");

            return res.status(400).json({
                message:
                    "Delivery cannot be completed because its current status is not DELIVERY_ATTEMPTED"
            });
        }

        const delivery = deliveryResult.rows[0];

        // --------------------------------------------------------
        // 7. Get order items + reservations
        // --------------------------------------------------------

        const orderItemsResult = await client.query(
            `
            SELECT
                oi.id AS order_item_id,
                oi.dealer_product_id,
                oi.quantity,

                sr.id AS reservation_id,
                sr.inventory_id,
                sr.reserved_quantity,
                sr.status AS reservation_status

            FROM order_items oi

            INNER JOIN stock_reservations sr
                ON sr.order_item_id = oi.id

            WHERE oi.order_id = $1

            FOR UPDATE
            `,
            [delivery.order_id]
        );
        console.log(
            "DELIVERY ORDER ITEMS:",
            orderItemsResult.rows
        );

        if (orderItemsResult.rows.length === 0) {

            await client.query("ROLLBACK");

            return res.status(400).json({
                message:
                    "No inventory reservations found for this order"
            });
        }

        // --------------------------------------------------------
        // 8. Consume inventory
        // --------------------------------------------------------

        for (const item of orderItemsResult.rows) {

            // ----------------------------------------------------
            // Reservation must be RESERVED
            // ----------------------------------------------------

            if (item.reservation_status !== "RESERVED") {

                await client.query("ROLLBACK");

                return res.status(400).json({
                    message:
                        `Inventory reservation ${item.reservation_id} ` +
                        `is not in RESERVED status`,
                    current_status:
                        item.reservation_status
                });
            }

            const quantity =
                Number(item.reserved_quantity);

            if (
                !Number.isFinite(quantity) ||
                quantity <= 0
            ) {

                await client.query("ROLLBACK");

                return res.status(400).json({
                    message:
                        `Invalid reserved quantity for order item ${item.order_item_id}`
                });
            }

            // ----------------------------------------------------
            // Lock inventory
            // ----------------------------------------------------

            const inventoryResult = await client.query(
                `
                SELECT
                    id,
                    physical_quantity,
                    reserved_quantity,
                    in_transit_quantity
                FROM inventory
                WHERE id = $1
                FOR UPDATE
                `,
                [item.inventory_id]
            );

            if (inventoryResult.rows.length === 0) {

                await client.query("ROLLBACK");

                return res.status(404).json({
                    message:
                        `Inventory ${item.inventory_id} not found`
                });
            }

            const inventory =
                inventoryResult.rows[0];

            const physicalQuantity =
                Number(inventory.physical_quantity);

            const reservedQuantity =
                Number(inventory.reserved_quantity);

            // ----------------------------------------------------
            // Safety checks
            // ----------------------------------------------------

            if (physicalQuantity < quantity) {

                await client.query("ROLLBACK");

                return res.status(400).json({
                    message:
                        `Insufficient physical inventory for inventory ${item.inventory_id}`
                });
            }

            if (reservedQuantity < quantity) {

                await client.query("ROLLBACK");

                return res.status(400).json({
                    message:
                        `Reserved quantity is insufficient for inventory ${item.inventory_id}`
                });
            }

            // ----------------------------------------------------
            // Reduce inventory
            // ----------------------------------------------------

            const updatedInventoryResult =
                await client.query(
                    `
                    UPDATE inventory
                    SET
                        physical_quantity =
                            physical_quantity - $1,

                        reserved_quantity =
                            reserved_quantity - $1,

                        updated_at = NOW()

                    WHERE id = $2

                    RETURNING
                        physical_quantity,
                        reserved_quantity
                    `,
                    [
                        quantity,
                        item.inventory_id
                    ]
                );

            const newPhysicalQuantity =
                Number(
                    updatedInventoryResult
                        .rows[0]
                        .physical_quantity
                );

            // ----------------------------------------------------
            // Inventory transaction
            // ----------------------------------------------------

            await client.query(
                `
                INSERT INTO inventory_transactions
                (
                    dealer_product_id,
                    transaction_type,
                    quantity,
                    reference_type,
                    reference_id,
                    previous_quantity,
                    new_quantity,
                    created_by,
                    created_at
                )
                VALUES
                (
                    $1,
                    'DELIVER',
                    $2,
                    'DELIVERY',
                    $3,
                    $4,
                    $5,
                    NULL,
                    NOW()
                )
                `,
                [
                    item.dealer_product_id,
                    quantity,
                    deliveryId,
                    physicalQuantity,
                    newPhysicalQuantity
                ]
            );

            // ----------------------------------------------------
            // Consume reservation
            // ----------------------------------------------------

            const reservationUpdateResult = await client.query(
                `
                UPDATE stock_reservations
                SET
                    status = 'CONSUMED',
                    consumed_at = NOW(),
                    updated_at = NOW()
                WHERE id = $1
                RETURNING
                    id,
                    status,
                    consumed_at
                `,
                [item.reservation_id]
            );

            console.log(
                "RESERVATION CONSUMED:",
                reservationUpdateResult.rows[0]
            );

            // ----------------------------------------------------
            // Mark order item delivered
            // ----------------------------------------------------

            const orderItemUpdateResult = await client.query(
                `
                UPDATE order_items
                SET
                    status = 'DELIVERED',
                    updated_at = NOW()
                WHERE id = $1
                RETURNING
                    id,
                    status
                `,
                [item.order_item_id]
            );

            console.log(
                "ORDER ITEM DELIVERED:",
                orderItemUpdateResult.rows[0]
            );
        }

        // --------------------------------------------------------
        // 9. Mark order DELIVERED
        // --------------------------------------------------------

        const orderResult = await client.query(
            `
            UPDATE orders
            SET
                status = 'DELIVERED',
                completed_at = COALESCE(
                    completed_at,
                    NOW()
                ),
                updated_at = NOW()
            WHERE id = $1
            RETURNING *
            `,
            [delivery.order_id]
        );

        if (orderResult.rows.length === 0) {

            await client.query("ROLLBACK");

            return res.status(404).json({
                message: "Order not found"
            });
        }

        const order = orderResult.rows[0];

        // --------------------------------------------------------
        // 10. CREDIT processing
        // --------------------------------------------------------

        if (order.payment_method === "CREDIT") {

            const creditAccountResult =
                await client.query(
                    `
                    SELECT
                        ca.id,
                        ca.current_balance,
                        ds.credit_limit,
                        ds.dealer_id,
                        ds.shop_id
                    FROM credit_accounts ca
                    INNER JOIN dealer_shopkeepers ds
                        ON ds.id =
                           ca.dealer_shopkeeper_id
                    WHERE ds.dealer_id = $1
                      AND ds.shop_id = $2
                      AND ca.status = 'ACTIVE'
                    FOR UPDATE
                    `,
                    [
                        order.dealer_id,
                        order.shop_id
                    ]
                );

            if (creditAccountResult.rows.length === 0) {

                await client.query("ROLLBACK");

                return res.status(400).json({
                    message:
                        "No active credit account found for this dealer-shopkeeper"
                });
            }

            const creditAccount =
                creditAccountResult.rows[0];

            const orderAmount =
                Number(order.total_amount);

            const previousBalance =
                Number(
                    creditAccount.current_balance
                );

            const creditLimit =
                Number(
                    creditAccount.credit_limit
                );

            const newBalance = previousBalance + orderAmount;

            // ----------------------------------------------------
            // Credit limit
            // ----------------------------------------------------

            if (newBalance > creditLimit) {

                await client.query("ROLLBACK");

                return res.status(400).json({
                    message:
                        "Order cannot be added to credit because credit limit would be exceeded",

                    current_balance:
                        previousBalance,

                    order_amount:
                        orderAmount,

                    credit_limit:
                        creditLimit,

                    required_balance:
                        newBalance
                });
            }

            // ----------------------------------------------------
            // Update credit balance
            // ----------------------------------------------------

            await client.query(
                `
                UPDATE credit_accounts
                SET
                    current_balance = $1,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = $2
                `,
                [
                    newBalance,
                    creditAccount.id
                ]
            );

            // ----------------------------------------------------
            // Ledger entry
            // ----------------------------------------------------

            await client.query(
                `
                INSERT INTO ledger_entries
                (
                    credit_account_id,
                    entry_type,
                    amount,
                    previous_balance,
                    new_balance,
                    reference_type,
                    reference_id,
                    description
                )
                VALUES
                (
                    $1,
                    'ORDER_CREDIT',
                    $2,
                    $3,
                    $4,
                    'ORDER',
                    $5,
                    $6
                )
                `,
                [
                    creditAccount.id,
                    orderAmount,
                    previousBalance,
                    newBalance,
                    order.id,
                    `Order ${order.order_number} added to credit`
                ]
            );
        }

        // --------------------------------------------------------
        // 11. Commit EVERYTHING
        // --------------------------------------------------------

        await client.query("COMMIT");

        // --------------------------------------------------------
        // 12. Success
        // --------------------------------------------------------

        return res.status(200).json({
            message:
                "OTP verified successfully. Goods can be handed over.",

            order: {
                id: order.id,
                order_number: order.order_number,
                status: order.status,
                completed_at: order.completed_at
            },

            delivery: {
                id: delivery.id,
                order_id: delivery.order_id,
                helper_id: delivery.helper_id,
                status: delivery.status,
                attempted_at: delivery.attempted_at,
                delivered_at: delivery.delivered_at
            },

            otp_verified: true
        });

    } catch (error) {

        if (client) {
            try {
                await client.query("ROLLBACK");
            } catch (rollbackError) {
                console.error(
                    "VERIFY OTP ROLLBACK ERROR:",
                    rollbackError
                );
            }
        }

        console.error(
            "VERIFY OTP ERROR:",
            error
        );

        return res.status(500).json({
            message: "Internal server error",
            error: error.message
        });

    } finally {

        if (client) {
            client.release();
        }
    }
};


// ============================================================
// RESEND DELIVERY OTP
//
// Only allowed after DELIVERY_ATTEMPTED.
// ============================================================

const resendDeliveryOTP = async (req, res) => {

    const { deliveryId } = req.params;

    if (!deliveryId) {
        return res.status(400).json({
            message: "deliveryId is required"
        });
    }

    if (!isValidUUID(deliveryId)) {
        return res.status(400).json({
            message: "Invalid deliveryId"
        });
    }

    let client;

    try {

        client = await pool.connect();

        await client.query("BEGIN");

        // --------------------------------------------------------
        // Lock delivery
        // --------------------------------------------------------

        const deliveryResult = await client.query(
            `
            SELECT
                id,
                order_id,
                status
            FROM deliveries
            WHERE id = $1
            FOR UPDATE
            `,
            [deliveryId]
        );

        if (deliveryResult.rows.length === 0) {

            await client.query("ROLLBACK");

            return res.status(404).json({
                message: "Delivery not found"
            });
        }

        const delivery =
            deliveryResult.rows[0];

        // --------------------------------------------------------
        // Validate status
        // --------------------------------------------------------

        if (delivery.status !== "DELIVERY_ATTEMPTED") {

            await client.query("ROLLBACK");

            return res.status(400).json({
                message: "OTP cannot be resent",
                delivery_status: delivery.status,
                required_status: "DELIVERY_ATTEMPTED"
            });
        }

        // --------------------------------------------------------
        // Expire previous active OTP
        // --------------------------------------------------------

        await client.query(
            `
            UPDATE delivery_otps
            SET
                status = 'EXPIRED',
                updated_at = NOW()
            WHERE delivery_id = $1
              AND status = 'ACTIVE'
            `,
            [deliveryId]
        );

        // --------------------------------------------------------
        // Generate new OTP
        // --------------------------------------------------------

        const otpCode = crypto
            .randomInt(100000, 1000000)
            .toString();

        // --------------------------------------------------------
        // Insert new OTP
        // --------------------------------------------------------

        const otpResult = await client.query(
            `
            INSERT INTO delivery_otps
            (
                delivery_id,
                otp_code,
                status,
                generated_at,
                expires_at,
                verification_attempts,
                created_at,
                updated_at
            )
            VALUES
            (
                $1,
                $2,
                'ACTIVE',
                NOW(),
                NOW() + INTERVAL '10 minutes',
                0,
                NOW(),
                NOW()
            )
            RETURNING
                id,
                delivery_id,
                status,
                generated_at,
                expires_at
            `,
            [
                deliveryId,
                otpCode
            ]
        );

        await client.query("COMMIT");

        return res.status(200).json({
            message:
                "Delivery OTP resent successfully",
            delivery_id:
                deliveryId,
            otp:
                otpCode,
            expires_at:
                otpResult.rows[0].expires_at
        });

    } catch (error) {

        if (client) {
            try {
                await client.query("ROLLBACK");
            } catch (rollbackError) {
                console.error(
                    "RESEND OTP ROLLBACK ERROR:",
                    rollbackError
                );
            }
        }

        console.error(
            "RESEND DELIVERY OTP ERROR:",
            error
        );

        return res.status(500).json({
            message: "Internal server error",
            error: error.message
        });

    } finally {

        if (client) {
            client.release();
        }
    }
};

// ============================================================
// GET MY ASSIGNED DELIVERIES
// ============================================================

const getMyDeliveries = async (req, res) => {
    try {
        // Get the logged-in user's ID from the JWT
        const userId = req.user.userId;

        // Find the delivery helper associated with this user
        const helperResult = await pool.query(
            `
            SELECT id
            FROM delivery_helpers
            WHERE user_id = $1
            LIMIT 1
            `,
            [userId]
        );

        if (helperResult.rows.length === 0) {
            return res.status(404).json({
                message: "Delivery helper profile not found"
            });
        }

        const helperId = helperResult.rows[0].id;

        // Retrieve deliveries assigned to this helper
        const result = await pool.query(
            `
            SELECT
                d.id AS delivery_id,
                d.order_id,
                d.helper_id,
                d.status AS delivery_status,
                d.assigned_at,
                d.out_for_delivery_at,
                d.attempted_at,
                d.delivered_at,

                o.order_number,
                o.status AS order_status,
                o.total_amount,
                o.payment_method,
                o.payment_status,

                s.id AS shop_id,
                s.shop_name,
                s.phone AS shop_phone,
                s.address_line1,
                s.address_line2,
                s.city,
                s.state,
                s.pincode,

                CONCAT_WS(
                    ', ',
                    NULLIF(s.address_line1, ''),
                    NULLIF(s.address_line2, ''),
                    NULLIF(s.city, ''),
                    NULLIF(s.state, ''),
                    NULLIF(s.pincode, '')
                ) AS delivery_address

            FROM deliveries d

            INNER JOIN orders o
                ON o.id = d.order_id

            LEFT JOIN shops s
                ON s.id = o.shop_id

            WHERE d.helper_id = $1

            ORDER BY d.assigned_at DESC NULLS LAST
            `,
            [helperId]
        );

        return res.status(200).json({
            message: "Assigned deliveries retrieved successfully",
            count: result.rows.length,
            deliveries: result.rows
        });

    } catch (error) {
        console.error("GET MY DELIVERIES ERROR:", error);

        return res.status(500).json({
            message: "Failed to retrieve assigned deliveries"
        });
    }
};
const getDealerDeliveryHelpers = async (req, res) => {
  try {
    const dealerId = req.dealer?.id;

    if (!dealerId) {
      return res.status(403).json({
        message: "Verified dealer information is required."
      });
    }

    const result = await pool.query(
      `
      SELECT
        id,
        name,
        phone,
        status
      FROM delivery_helpers
      WHERE dealer_id = $1
        AND status = 'ACTIVE'
      ORDER BY name ASC
      `,
      [dealerId]
    );

    return res.status(200).json({
      message: "Delivery helpers retrieved successfully",
      total_helpers: result.rows.length,
      helpers: result.rows
    });

  } catch (error) {
    console.error("Get Dealer Delivery Helpers Error:", error);

    return res.status(500).json({
      message: "Unable to retrieve delivery helpers."
    });
  }
};


// ============================================================
// EXPORTS
// ============================================================

const retiredHelperAction = (req, res) => res.status(410).json({ message: 'Delivery is now dispatched by the dealer and confirmed by the shopkeeper in their order portal.' });

module.exports = {
    assignDelivery,
    startDelivery: retiredHelperAction,
    deliveryAttempt: retiredHelperAction,
    generateDeliveryOTP: retiredHelperAction,
    resendDeliveryOTP: retiredHelperAction,
    verifyDeliveryOTP: retiredHelperAction,    
    getMyDeliveries,
    getDealerDeliveryHelpers



};