const pool = require("../config/db");

const respondToPaymentNotification = async (req, res) => {
  const client = await pool.connect();

  try {
    const { notificationId } = req.params;

    const {
      responseType,
      partialAmount,
      promisedDate
    } = req.body;

    // 1. Validate response type
    const allowedResponses = [
      "PAY_NOW",
      "PAY_PARTIAL",
      "PAY_TOMORROW",
      "PAY_ON_DATE",
      "OTHER_DATE"
    ];

    if (!responseType) {
      return res.status(400).json({
        message: "responseType is required"
      });
    }

    if (!allowedResponses.includes(responseType)) {
      return res.status(400).json({
        message:
          "Invalid responseType. Allowed values: PAY_NOW, PAY_PARTIAL, PAY_TOMORROW, PAY_ON_DATE, OTHER_DATE"
      });
    }

    // 2. Validate PAY_PARTIAL
    if (responseType === "PAY_PARTIAL") {
      if (
        partialAmount === undefined ||
        partialAmount === null ||
        Number(partialAmount) <= 0
      ) {
        return res.status(400).json({
          message: "partialAmount must be greater than 0 for PAY_PARTIAL"
        });
      }
    }

    // 3. Validate date-based responses
    if (
      ["PAY_ON_DATE", "OTHER_DATE"].includes(responseType) &&
      !promisedDate
    ) {
      return res.status(400).json({
        message: "promisedDate is required for date-based responses"
      });
    }

    await client.query("BEGIN");

    // 4. Lock notification
    const notificationResult = await client.query(
      `
      SELECT
        id,
        credit_account_id,
        scheduled_at,
        sent_at,
        status,
        created_by,
        created_at
      FROM payment_notifications
      WHERE id = $1
      FOR UPDATE
      `,
      [notificationId]
    );

    if (notificationResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Payment notification not found"
      });
    }

    const notification = notificationResult.rows[0];

    // 5. Prevent duplicate response
    if (!["SENT", "AWAITING_RESPONSE"].includes(notification.status)) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "This payment reminder is not awaiting a response"
      });
    }

    // Also check whether a response already exists
    const existingResponse = await client.query(
      `
      SELECT id, response_type, partial_amount, promised_date, responded_at
      FROM payment_notification_responses
      WHERE payment_notification_id = $1
      LIMIT 1
      `,
      [notificationId]
    );

    if (existingResponse.rows.length > 0) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "Payment notification already has a response",
        existingResponse: existingResponse.rows[0]
      });
    }

    // 6. Insert response
    const responseResult = await client.query(
      `
      INSERT INTO payment_notification_responses (
        payment_notification_id,
        response_type,
        partial_amount,
        promised_date,
        responded_at
      )
      VALUES ($1, $2, $3, $4, NOW())
      RETURNING *
      `,
      [
        notificationId,
        responseType,
        responseType === "PAY_PARTIAL"
          ? Number(partialAmount)
          : null,
        ["PAY_ON_DATE", "OTHER_DATE"].includes(responseType)
          ? promisedDate
          : null
      ]
    );

    // 7. Mark notification as responded
    const updatedNotification = await client.query(
      `
      UPDATE payment_notifications
      SET
        status = 'RESPONDED',
        sent_at = COALESCE(sent_at, NOW())
      WHERE id = $1
      RETURNING *
      `,
      [notificationId]
    );

    await client.query("COMMIT");

    // 8. Return complete result
    return res.status(200).json({
      message: "Payment notification responded successfully",

      response: responseResult.rows[0],

      notification: updatedNotification.rows[0]
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error(
      "Respond payment notification error:",
      error
    );

    return res.status(500).json({
      message: "Failed to respond to payment notification",
      error: error.message
    });

  } finally {
    client.release();
  }
};

module.exports = {
  respondToPaymentNotification
};
