const pool = require("../config/db");

const deliveryHelperOwnership = async (req, res, next) => {
    try {
        const userId = req.user.userId;
        const deliveryId = req.params.deliveryId;

        // Find the logged-in helper
        const helperResult = await pool.query(
            `SELECT id
             FROM delivery_helpers
             WHERE user_id = $1
             LIMIT 1`,
            [userId]
        );

        if (helperResult.rows.length === 0) {
            return res.status(404).json({
                message: "Delivery helper profile not found."
            });
        }

        const helperId = helperResult.rows[0].id;

        // Verify that this delivery belongs to the helper
        const deliveryResult = await pool.query(
            `SELECT id, helper_id, status
             FROM deliveries
             WHERE id = $1
               AND helper_id = $2`,
            [deliveryId, helperId]
        );

        if (deliveryResult.rows.length === 0) {
            return res.status(404).json({
                message: "Delivery not found or not assigned to you."
            });
        }

        req.deliveryHelperId = helperId;
        req.delivery = deliveryResult.rows[0];

        next();

    } catch (error) {
        console.error("Delivery ownership validation error:", error);

        return res.status(500).json({
            message: "Unable to validate delivery ownership."
        });
    }
};

module.exports = deliveryHelperOwnership;