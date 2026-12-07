const cron = require("node-cron");
const pool = require("../config/db");

const startNotificationScheduler = () => {

    // Run every minute
    cron.schedule("* * * * *", async () => {

        const client = await pool.connect();

        try {
            const result = await client.query(`
                UPDATE payment_notifications
                SET
                    status = 'SENT',
                    sent_at = NOW(),
                    updated_at = NOW()
                WHERE status = 'SCHEDULED'
                  AND scheduled_at <= NOW()
                RETURNING id, credit_account_id, scheduled_at, sent_at, status
            `);

            await require('../controllers/receiptWorkflowController').queueReceiptReminders(client);
            if (result.rows.length > 0) {
                console.log(
                    "Payment notifications sent:",
                    result.rows
                );
            }

        } catch (error) {

            console.error(
                "Notification scheduler error:",
                error.message
            );

        } finally {
            client.release();
        }
    });

    console.log("Payment notification scheduler started");
};

module.exports = startNotificationScheduler;