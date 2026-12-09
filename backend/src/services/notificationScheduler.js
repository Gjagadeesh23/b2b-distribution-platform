const cron = require("node-cron");
const pool = require("../config/db");

function deliverDueReminders(db) {
    return db.query(`
        UPDATE payment_notifications pn
        SET status = CASE WHEN ca.status = 'ACTIVE' AND ca.current_balance > 0 THEN 'SENT' ELSE 'CANCELLED' END,
            sent_at = CASE WHEN ca.status = 'ACTIVE' AND ca.current_balance > 0 THEN NOW() END,
            updated_at = NOW()
        FROM credit_accounts ca
        WHERE pn.credit_account_id = ca.id AND pn.status = 'SCHEDULED' AND pn.scheduled_at <= NOW()
        RETURNING pn.id
    `);
}

const startNotificationScheduler = () => {

    // Run every minute
    cron.schedule("* * * * *", async () => {

        let client;

        try {
            client = await pool.connect();
            const result = await deliverDueReminders(client);

            await require('../controllers/receiptWorkflowController').queueReceiptReminders(client);
            if (result.rows.length > 0) {
                console.log(
                    "Scheduled payment reminders processed:",
                    result.rowCount
                );
            }

        } catch (error) {

            console.error(
                "Notification scheduler error:",
                error.message
            );

        } finally {
            client?.release();
        }
    });

    console.log("Payment notification scheduler started");
};

module.exports = startNotificationScheduler;
module.exports.deliverDueReminders = deliverDueReminders;
