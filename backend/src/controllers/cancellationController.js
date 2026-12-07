const pool = require("../config/db");
const { isValidUUID } = require("../utils/validation");


// ============================================================
// CANCEL ORDER
// ============================================================
//
// Allowed:
//
// PLACED
// CONFIRMED
//
// Not allowed:
//
// DELIVERY_ASSIGNED
// OUT_FOR_DELIVERY
// DELIVERY_ATTEMPTED
// DELIVERED
// CANCELLED
//
// Cancellation releases RESERVED inventory.
// Physical inventory is NOT changed.
//
// ============================================================

const cancelOrder = async (req, res) => {

    const { orderId } = req.params;
    const { reason } = req.body;

    let client;

    try {

        // ====================================================
        // 1. VALIDATE ORDER ID
        // ====================================================

        if (!orderId || !isValidUUID(orderId)) {

            return res.status(400).json({
                message: "Invalid orderId"
            });

        }


        // ====================================================
        // 2. VALIDATE CANCELLATION REASON
        // ====================================================

        if (
            reason !== undefined &&
            reason !== null &&
            String(reason).trim().length > 500
        ) {

            return res.status(400).json({
                message: "Cancellation reason cannot exceed 500 characters"
            });

        }


        client = await pool.connect();

        await client.query("BEGIN");


        // ====================================================
        // 3. LOCK ORDER
        // ====================================================

        const orderResult = await client.query(
            `
            SELECT
                id,
                order_number,
                shop_id,
                dealer_id,
                status,
                payment_method,
                payment_status,
                subtotal,
                discount_amount,
                tax_amount,
                total_amount,
                cancelled_at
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


        // ====================================================
        // 4. PREVENT DOUBLE CANCELLATION
        // ====================================================

        if (order.status === "CANCELLED") {

            await client.query("ROLLBACK");

            return res.status(409).json({
                message: "Order is already cancelled",
                order_id: order.id,
                order_number: order.order_number,
                status: order.status,
                cancelled_at: order.cancelled_at
            });

        }


        // ====================================================
        // 5. CHECK ORDER STATUS
        // ====================================================

        const cancellableStatuses = [
            "PLACED",
            "CONFIRMED"
        ];


        if (!cancellableStatuses.includes(order.status)) {

            await client.query("ROLLBACK");

            return res.status(409).json({
                message:
                    `Order cannot be cancelled from status ${order.status}`,
                order_id: order.id,
                order_number: order.order_number,
                status: order.status
            });

        }


        // ====================================================
        // 6. PAID UPI ORDERS NEED REFUND HANDLING
        // ====================================================
        //
        // We do NOT silently cancel a paid order because that
        // would leave the financial side inconsistent.
        //
        // Refund workflow will be implemented separately.
        //
        // ====================================================

        if (
            order.payment_method === "UPI" &&
            order.payment_status === "PAID"
        ) {

            await client.query("ROLLBACK");

            return res.status(409).json({
                message:
                    "Paid UPI order cannot be cancelled until refund processing is available",
                order_id: order.id,
                order_number: order.order_number,
                payment_method: order.payment_method,
                payment_status: order.payment_status,
                total_amount: order.total_amount
            });

        }


        // ====================================================
        // 7. CHECK DELIVERY
        // ====================================================

        const deliveryResult = await client.query(
            `
            SELECT
                id,
                status
            FROM deliveries
            WHERE order_id = $1
            ORDER BY created_at DESC
            LIMIT 1
            FOR UPDATE
            `,
            [orderId]
        );


        if (deliveryResult.rows.length > 0) {

            const delivery = deliveryResult.rows[0];

            await client.query("ROLLBACK");

            return res.status(409).json({
                message:
                    "Order cannot be cancelled because delivery processing has already started",
                order_id: order.id,
                delivery_id: delivery.id,
                delivery_status: delivery.status
            });

        }


        // ====================================================
        // 8. GET RESERVED INVENTORY
        // ====================================================

        const reservationResult = await client.query(
            `
            SELECT
                sr.id AS reservation_id,
                sr.inventory_id,
                sr.order_item_id,
                sr.reserved_quantity,
                sr.status AS reservation_status,

                oi.dealer_product_id,
                oi.quantity,
                oi.status AS order_item_status

            FROM stock_reservations sr

            INNER JOIN order_items oi
                ON oi.id = sr.order_item_id

            WHERE oi.order_id = $1

            FOR UPDATE
            `,
            [orderId]
        );


        if (reservationResult.rows.length === 0) {

            await client.query("ROLLBACK");

            return res.status(400).json({
                message:
                    "No inventory reservations found for this order"
            });

        }


        // ====================================================
        // 9. RELEASE EACH RESERVATION
        // ====================================================

        let releasedQuantity = 0;


        for (const reservation of reservationResult.rows) {

            // ------------------------------------------------
            // Reservation must still be RESERVED
            // ------------------------------------------------

            if (reservation.reservation_status !== "RESERVED") {

                await client.query("ROLLBACK");

                return res.status(409).json({
                    message:
                        `Reservation ${reservation.reservation_id} cannot be released`,
                    current_status:
                        reservation.reservation_status
                });

            }


            const quantity =
                Number(reservation.reserved_quantity);


            if (
                !Number.isFinite(quantity) ||
                quantity <= 0
            ) {

                await client.query("ROLLBACK");

                return res.status(400).json({
                    message:
                        `Invalid reserved quantity for reservation ${reservation.reservation_id}`
                });

            }


            // ------------------------------------------------
            // Lock inventory
            // ------------------------------------------------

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
                [reservation.inventory_id]
            );


            if (inventoryResult.rows.length === 0) {

                await client.query("ROLLBACK");

                return res.status(404).json({
                    message:
                        `Inventory ${reservation.inventory_id} not found`
                });

            }


            const inventory =
                inventoryResult.rows[0];


            const currentReservedQuantity =
                Number(inventory.reserved_quantity);


            const physicalQuantity =
                Number(inventory.physical_quantity);


            // ------------------------------------------------
            // Safety check
            // ------------------------------------------------

            if (
                !Number.isFinite(currentReservedQuantity) ||
                currentReservedQuantity < quantity
            ) {

                await client.query("ROLLBACK");

                return res.status(409).json({
                    message:
                        `Inventory reserved quantity is insufficient for inventory ${inventory.id}`,
                    reserved_quantity:
                        currentReservedQuantity,
                    release_quantity:
                        quantity
                });

            }


            // ------------------------------------------------
            // RELEASE RESERVED QUANTITY
            // ------------------------------------------------

            const newReservedQuantity =
                currentReservedQuantity - quantity;


            await client.query(
                `
                UPDATE inventory
                SET
                    reserved_quantity = $1,
                    updated_at = NOW()
                WHERE id = $2
                `,
                [
                    newReservedQuantity,
                    inventory.id
                ]
            );


            // ------------------------------------------------
            // INVENTORY TRANSACTION
            // ------------------------------------------------
            //
            // Physical quantity does not change.
            //
            // We record the release using the existing
            // RELEASE_RESERVATION transaction type.
            //
            // ------------------------------------------------

            await client.query(
                `
                INSERT INTO inventory_transactions (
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
                VALUES (
                    $1,
                    'RELEASE_RESERVATION',
                    $2,
                    'ORDER',
                    $3,
                    $4,
                    $5,
                    NULL,
                    NOW()
                )
                `,
                [
                    reservation.dealer_product_id,
                    quantity,
                    order.id,
                    physicalQuantity,
                    physicalQuantity
                ]
            );


            // ------------------------------------------------
            // MARK RESERVATION RELEASED
            // ------------------------------------------------

            await client.query(
                `
                UPDATE stock_reservations
                SET
                    status = 'RELEASED',
                    released_at = NOW(),
                    updated_at = NOW()
                WHERE id = $1
                `,
                [reservation.reservation_id]
            );


            // ------------------------------------------------
            // MARK ORDER ITEM CANCELLED
            // ------------------------------------------------

            await client.query(
                `
                UPDATE order_items
                SET
                    status = 'CANCELLED',
                    updated_at = NOW()
                WHERE id = $1
                `,
                [reservation.order_item_id]
            );


            releasedQuantity += quantity;

        }


        // ====================================================
        // 10. CANCEL ORDER
        // ====================================================

        const cancellationReason =
            reason === undefined ||
            reason === null ||
            String(reason).trim() === ""
                ? "Order cancelled"
                : String(reason).trim();


        const updatedOrderResult = await client.query(
            `
            UPDATE orders
            SET
                status = 'CANCELLED',
                cancelled_at = NOW(),
                updated_at = NOW()
            WHERE id = $1
            RETURNING
                id,
                order_number,
                status,
                payment_method,
                payment_status,
                subtotal,
                discount_amount,
                tax_amount,
                total_amount,
                cancelled_at,
                updated_at
            `,
            [orderId]
        );


        // ====================================================
        // 11. COMMIT EVERYTHING
        // ====================================================

        await client.query("COMMIT");


        // ====================================================
        // 12. SUCCESS
        // ====================================================

        return res.status(200).json({

            message: "Order cancelled successfully",

            order:
                updatedOrderResult.rows[0],

            cancellation: {
                reason: cancellationReason,
                released_quantity: releasedQuantity
            },

            inventory: {
                reservations_released: reservationResult.rows.length,
                physical_quantity_changed: false
            }

        });

    } catch (error) {

        if (client) {

            try {
                await client.query("ROLLBACK");
            } catch (rollbackError) {
                console.error(
                    "CANCELLATION ROLLBACK ERROR:",
                    rollbackError
                );
            }

        }


        console.error(
            "CANCEL ORDER ERROR:",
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


module.exports = {
    cancelOrder
};