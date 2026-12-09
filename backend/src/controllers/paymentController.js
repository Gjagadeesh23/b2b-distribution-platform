const pool = require("../config/db");
const { isValidUUID } = require("../utils/validation");

/*
|--------------------------------------------------------------------------
| PAYMENT / CREDIT CONTROLLER
|--------------------------------------------------------------------------
| Business rule:
| Shopkeeper <-> Dealer is responsible for payments.
| Delivery helper NEVER collects payment.
|
| Tables used:
| credit_accounts
| ledger_entries
| payments
| payment_notifications
| payment_notification_responses
|--------------------------------------------------------------------------
*/


/*
|--------------------------------------------------------------------------
| GET CREDIT ACCOUNT
|--------------------------------------------------------------------------
| GET /api/payments/account/:creditAccountId
|--------------------------------------------------------------------------
*/
const getCreditAccount = async (req, res) => {
  const { creditAccountId } = req.params;

  try {
    const result = await pool.query(
      `
      SELECT
        ca.id AS credit_account_id,
        ca.dealer_shopkeeper_id,
        ca.current_balance,
        ca.status,
        ca.created_at,
        ca.updated_at,

        ds.dealer_id,
        ds.shop_id,
        ds.payment_terms,
        ds.credit_limit,
        (SELECT COALESCE(SUM(o.total_amount),0) FROM orders o
          WHERE o.dealer_id=ds.dealer_id AND o.shop_id=ds.shop_id AND o.payment_method='CREDIT'
            AND o.status IN ('CONFIRMED','DELIVERY_ASSIGNED','OUT_FOR_DELIVERY','DELIVERY_ATTEMPTED','DELIVERY_FAILED')) AS reserved_credit,
        ds.status AS relationship_status

      FROM credit_accounts ca
      JOIN dealer_shopkeepers ds
        ON ds.id = ca.dealer_shopkeeper_id

      WHERE ca.id = $1
      `,
      [creditAccountId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Credit account not found"
      });
    }

    const account = result.rows[0];

    const creditLimit = Number(account.credit_limit || 0);
    const outstandingBalance = Number(account.current_balance || 0);

    const availableCredit = Math.max(
      creditLimit - outstandingBalance - Number(account.reserved_credit || 0),
      0
    );

    return res.status(200).json({
      message: "Credit account retrieved successfully",

      account: {
        ...account,

        credit_limit: creditLimit,
        outstanding_balance: outstandingBalance,
        reserved_credit: Number(account.reserved_credit || 0),
        available_credit: availableCredit
      }
    });

  } catch (error) {
    console.error("getCreditAccount error:", error);

    return res.status(500).json({
      message: "Failed to retrieve credit account",
      error: error.message
    });
  }
};


/*
|--------------------------------------------------------------------------
| GET LEDGER
|--------------------------------------------------------------------------
| GET /api/payments/account/:creditAccountId/ledger
|--------------------------------------------------------------------------
*/
const getLedger = async (req, res) => {
  const { creditAccountId } = req.params;

  try {
    const accountResult = await pool.query(
      `
      SELECT
        id,
        current_balance,
        status
      FROM credit_accounts
      WHERE id = $1
      `,
      [creditAccountId]
    );

    if (accountResult.rows.length === 0) {
      return res.status(404).json({
        message: "Credit account not found"
      });
    }

    const ledgerResult = await pool.query(
      `
      SELECT
        id,
        credit_account_id,
        entry_type,
        amount,
        previous_balance,
        new_balance,
        reference_type,
        reference_id,
        description,
        created_by,
        created_at
      FROM ledger_entries
      WHERE credit_account_id = $1
      ORDER BY created_at DESC
      `,
      [creditAccountId]
    );

    return res.status(200).json({
      message: "Ledger retrieved successfully",
      current_balance: accountResult.rows[0].current_balance,
      ledger: ledgerResult.rows
    });

  } catch (error) {
    console.error("getLedger error:", error);

    return res.status(500).json({
      message: "Failed to retrieve ledger",
      error: error.message
    });
  }
};


/*
|--------------------------------------------------------------------------
| RECORD PAYMENT
|--------------------------------------------------------------------------
| POST /api/payments/account/:creditAccountId
|
| Body:
| {
|   "amount": 500,
|   "payment_method": "UPI",
|   "reference_type": "PAYMENT",
|   "reference_id": null,
|   "notes": "Partial payment"
| }
|--------------------------------------------------------------------------
*/
const recordPayment = (req, res) => postCreditPayment(req, res);

const confirmReminderPayment = (req, res) => postCreditPayment(req, res, req.params.responseId);

const postCreditPayment = async (req, res, responseId) => {
  const { creditAccountId } = req.params;

  let {
    amount,
    payment_method,
    reference_type = "PAYMENT",
    reference_id = null,
    notes = null,
    created_by = null
  } = req.body;

  const transferReference = typeof req.body.transaction_reference === "string" ? req.body.transaction_reference.trim() : "";
  if (responseId) {
    if (req.user?.role !== "DEALER") return res.status(403).json({ message: "Distributor access required." });
    if (!isValidUUID(responseId) || !transferReference || transferReference.length > 100 || /^DEMO-/i.test(transferReference)) {
      return res.status(400).json({ message: "Enter the UPI reference from the settled transfer." });
    }
  }
  const client = await pool.connect();

  try {
    if (!responseId && (!Number.isFinite(Number(amount)) || Number(amount) <= 0)) {
      return res.status(400).json({
        message: "Payment amount must be greater than zero"
      });
    }

    if (!responseId && !payment_method) {
      return res.status(400).json({
        message: "payment_method is required"
      });
    }

    await client.query("BEGIN");

    /*
    |--------------------------------------------------------------------------
    | Lock credit account
    |--------------------------------------------------------------------------
    */
    const accountResult = await client.query(
      `
      SELECT
        id,
        current_balance,
        status
      FROM credit_accounts
      WHERE id = $1
      FOR UPDATE
      `,
      [creditAccountId]
    );

    if (accountResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Credit account not found"
      });
    }

    const account = accountResult.rows[0];

    if (account.status !== "ACTIVE") {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "Credit account is not active"
      });
    }

    if (responseId) {
      const { rows: [proposal] } = await client.query(
        `SELECT r.partial_amount FROM payment_notification_responses r
         JOIN payment_notifications pn ON pn.id = r.payment_notification_id
         JOIN credit_accounts ca ON ca.id = pn.credit_account_id
         JOIN dealer_shopkeepers ds ON ds.id = ca.dealer_shopkeeper_id
         JOIN dealers d ON d.id = ds.dealer_id
         WHERE r.id = $1 AND ca.id = $2 AND d.owner_user_id = $3
           AND d.verification_status = 'VERIFIED' AND r.response_type = 'PAY_PARTIAL'
           AND r.requires_payment_confirmation AND pn.status = 'RESPONDED'`,
        [responseId, creditAccountId, req.user.userId]
      );
      if (!proposal) {
        await client.query("ROLLBACK");
        return res.status(404).json({ message: "Partial payment proposal not found." });
      }
      await lockTransferReference(client, transferReference);
      const { rows: duplicates } = await client.query(
        `SELECT id FROM payments WHERE reference_type = 'REMINDER_RESPONSE'
           AND (reference_id = $1 OR notes = $2) LIMIT 1`,
        [responseId, transferReference]
      );
      const usedForOrder = (await client.query(
        "SELECT id FROM order_payments WHERE transaction_reference = $1 LIMIT 1", [transferReference]
      )).rowCount;
      if (duplicates.length || usedForOrder) {
        await client.query("ROLLBACK");
        return res.status(409).json({ message: "This proposal or UPI reference has already been recorded." });
      }
      amount = proposal.partial_amount;
      payment_method = "UPI";
      reference_type = "REMINDER_RESPONSE";
      reference_id = responseId;
      notes = transferReference;
      created_by = req.user.userId;
    }

    const previousBalance = Number(account.current_balance);
    const paymentAmount = Number(amount);

    /*
    |--------------------------------------------------------------------------
    | Payment cannot exceed outstanding balance
    |--------------------------------------------------------------------------
    */
    if (paymentAmount > previousBalance) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "Payment amount cannot exceed outstanding balance",
        outstanding_balance: previousBalance
      });
    }

    const newBalance = previousBalance - paymentAmount;

    /*
    |--------------------------------------------------------------------------
    | Insert payment
    |--------------------------------------------------------------------------
    */
    const paymentResult = await client.query(
      `
      INSERT INTO payments (
        credit_account_id,
        amount,
        payment_method,
        payment_date,
        reference_type,
        reference_id,
        previous_balance,
        new_balance,
        notes,
        created_by,
        created_at
      )
      VALUES (
        $1,
        $2,
        $3,
        NOW(),
        $4,
        $5,
        $6,
        $7,
        $8,
        $9,
        NOW()
      )
      RETURNING *
      `,
      [
        creditAccountId,
        paymentAmount,
        payment_method,
        reference_type,
        reference_id,
        previousBalance,
        newBalance,
        notes,
        created_by
      ]
    );

    /*
    |--------------------------------------------------------------------------
    | Update credit account
    |--------------------------------------------------------------------------
    */
    await client.query(
      `
      UPDATE credit_accounts
      SET
        current_balance = $1,
        updated_at = NOW()
      WHERE id = $2
      `,
      [
        newBalance,
        creditAccountId
      ]
    );

    /*
    |--------------------------------------------------------------------------
    | Ledger entry
    |--------------------------------------------------------------------------
    */
    await client.query(
      `
      INSERT INTO ledger_entries (
        credit_account_id,
        entry_type,
        amount,
        previous_balance,
        new_balance,
        reference_type,
        reference_id,
        description,
        created_by,
        created_at
      )
      VALUES (
        $1,
        'PAYMENT',
        $2,
        $3,
        $4,
        $5,
        $6,
        $7,
        $8,
        NOW()
      )
      `,
      [
        creditAccountId,
        paymentAmount,
        previousBalance,
        newBalance,
        responseId ? "PAYMENT" : reference_type,
        paymentResult.rows[0].id,
        `Payment received through ${payment_method}`,
        created_by
      ]
    );

    await client.query("COMMIT");

    return res.status(201).json({
      message: "Payment recorded successfully",

      payment: paymentResult.rows[0],

      balance: {
        previous_balance: previousBalance,
        payment_amount: paymentAmount,
        new_balance: newBalance
      }
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("recordPayment error:", error);

    return res.status(500).json({
      message: "Failed to record payment",
      error: error.message
    });

  } finally {
    client.release();
  }
};


/*
|--------------------------------------------------------------------------
| SCHEDULE PAYMENT NOTIFICATION
|--------------------------------------------------------------------------
| POST /api/payments/account/:creditAccountId/notifications
|
| Body:
| {
|   "scheduled_at": "2026-09-18T10:00:00",
|   "created_by": null
| }
|--------------------------------------------------------------------------
*/
const schedulePaymentNotification = async (req, res) => {
  const { creditAccountId } = req.params;

  // Prevent crash if req.body is undefined
  const {
    scheduled_at,
    created_by = null
  } = req.body || {};

  try {
    // --------------------------------------------------------
    // 1. Validate scheduled_at
    // --------------------------------------------------------

    if (!scheduled_at) {
      return res.status(400).json({
        message: "scheduled_at is required"
      });
    }

    // --------------------------------------------------------
    // 2. Validate credit account
    // --------------------------------------------------------

    const accountResult = await pool.query(
      `
      SELECT
        id,
        current_balance,
        status
      FROM credit_accounts
      WHERE id = $1
      `,
      [creditAccountId]
    );

    if (accountResult.rows.length === 0) {
      return res.status(404).json({
        message: "Credit account not found"
      });
    }

    const account = accountResult.rows[0];

    // --------------------------------------------------------
    // 3. Check account status
    // --------------------------------------------------------

    if (account.status !== "ACTIVE") {
      return res.status(400).json({
        message: "Credit account is not active"
      });
    }

    // --------------------------------------------------------
    // 4. Check outstanding balance
    // --------------------------------------------------------

    if (Number(account.current_balance) <= 0) {
      return res.status(400).json({
        message: "No outstanding balance exists for this account"
      });
    }

    // --------------------------------------------------------
    // 5. Schedule payment notification
    // --------------------------------------------------------

    const notificationResult = await pool.query(
      `
      INSERT INTO payment_notifications (
        credit_account_id,
        scheduled_at,
        status,
        created_by,
        created_at,
        updated_at
      )
      VALUES (
        $1,
        $2,
        'SCHEDULED',
        $3,
        NOW(),
        NOW()
      )
      RETURNING *
      `,
      [
        creditAccountId,
        scheduled_at,
        created_by
      ]
    );

    // --------------------------------------------------------
    // 6. Response
    // --------------------------------------------------------

    return res.status(201).json({
      message: "Payment notification scheduled successfully",
      notification: notificationResult.rows[0]
    });

  } catch (error) {
    console.error(
      "schedulePaymentNotification error:",
      error
    );

    return res.status(500).json({
      message: "Failed to schedule payment notification",
      error: error.message
    });
  }
};


/*
|--------------------------------------------------------------------------
| GET PAYMENT NOTIFICATIONS
|--------------------------------------------------------------------------
| GET /api/payments/account/:creditAccountId/notifications
|--------------------------------------------------------------------------
*/
const getPaymentNotifications = async (req, res) => {
  const { creditAccountId } = req.params;

  try {
    const result = await pool.query(
      `
      SELECT
        id,
        credit_account_id,
        scheduled_at,
        sent_at,
        status,
        created_by,
        created_at,
        updated_at
      FROM payment_notifications
      WHERE credit_account_id = $1
      ORDER BY scheduled_at DESC
      `,
      [creditAccountId]
    );

    return res.status(200).json({
      message: "Payment notifications retrieved successfully",
      notifications: result.rows
    });

  } catch (error) {
    console.error("getPaymentNotifications error:", error);

    return res.status(500).json({
      message: "Failed to retrieve payment notifications",
      error: error.message
    });
  }
};


/*
|--------------------------------------------------------------------------
| RESPOND TO PAYMENT NOTIFICATION
|--------------------------------------------------------------------------
| POST /api/payments/notifications/:notificationId/respond
|
| PAY_NOW:
|   Records the full outstanding amount as payment.
|
| PAY_PARTIAL:
|   Requires partial_amount.
|   Records actual payment and reduces balance.
|
| PAY_TOMORROW:
|   Only records promise.
|   Does NOT reduce balance.
|
| PAY_ON_DATE:
|   Only records promise.
|   Does NOT reduce balance.
|
| Body example:
|
| {
|   "response_type": "PAY_PARTIAL",
|   "partial_amount": 500,
|   "payment_method": "UPI",
|   "promised_date": null,
|   "created_by": null
| }
|--------------------------------------------------------------------------
*/
const respondToPaymentNotification = async (req, res) => {
  const { notificationId } = req.params;
  
  console.log("RESPOND NOTIFICATION ID:", notificationId);

  let {
    response_type,
    partial_amount = null,
    promised_date = null,
    payment_method = null,
    created_by = null
  } = req.body;

  const allowedResponses = [
    "PAY_NOW",
    "PAY_PARTIAL",
    "PAY_TOMORROW",
    "PAY_ON_DATE"
  ];

  const client = await pool.connect();

  try {
    if (!response_type) {
      return res.status(400).json({
        message: "response_type is required"
      });
    }

    if (!allowedResponses.includes(response_type)) {
      return res.status(400).json({
        message: "Invalid response_type",
        allowed_values: allowedResponses
      });
    }

    if (
      response_type === "PAY_PARTIAL" &&
      (!partial_amount || Number(partial_amount) <= 0)
    ) {
      return res.status(400).json({
        message: "partial_amount must be greater than zero for PAY_PARTIAL"
      });
    }

    if (
      response_type === "PAY_ON_DATE" &&
      !promised_date
    ) {
      return res.status(400).json({
        message: "promised_date is required for PAY_ON_DATE"
      });
    }

    await client.query("BEGIN");

    /*
    |--------------------------------------------------------------------------
    | Lock notification
    |--------------------------------------------------------------------------
    */
    const notificationResult = await client.query(
      `
      SELECT
        id,
        credit_account_id,
        scheduled_at,
        sent_at,
        status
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

    if (
      !["SENT", "AWAITING_RESPONSE"].includes(notification.status)
    ) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: `Notification is already ${notification.status}`
      });
    }

    /*
    |--------------------------------------------------------------------------
    | Prevent duplicate response
    |--------------------------------------------------------------------------
    */
    const existingResponse = await client.query(
      `
      SELECT id
      FROM payment_notification_responses
      WHERE payment_notification_id = $1
      LIMIT 1
      `,
      [notificationId]
    );

    if (existingResponse.rows.length > 0) {
      await client.query("ROLLBACK");

      return res.status(409).json({
        message: "A response already exists for this notification"
      });
    }

    /*
    |--------------------------------------------------------------------------
    | Lock credit account
    |--------------------------------------------------------------------------
    */
    const accountResult = await client.query(
      `
      SELECT
        id,
        current_balance,
        status
      FROM credit_accounts
      WHERE id = $1
      FOR UPDATE
      `,
      [notification.credit_account_id]
    );

    if (accountResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Credit account not found"
      });
    }

    const account = accountResult.rows[0];

    /*
    |--------------------------------------------------------------------------
    | Validate payment responses
    |--------------------------------------------------------------------------
    */
    if (
      response_type === "PAY_NOW" ||
      response_type === "PAY_PARTIAL"
    ) {
      if (!payment_method) {
        await client.query("ROLLBACK");

        return res.status(400).json({
          message: "payment_method is required when making a payment"
        });
      }
    }

    let payment = null;
    let previousBalance = Number(account.current_balance);
    let newBalance = previousBalance;

    /*
    |--------------------------------------------------------------------------
    | PAY_NOW
    |--------------------------------------------------------------------------
    */
    if (response_type === "PAY_NOW") {

      if (previousBalance <= 0) {
        await client.query("ROLLBACK");

        return res.status(400).json({
          message: "No outstanding balance exists"
        });
      }

      const paymentAmount = previousBalance;

      const paymentResult = await client.query(
        `
        INSERT INTO payments (
          credit_account_id,
          amount,
          payment_method,
          payment_date,
          reference_type,
          reference_id,
          previous_balance,
          new_balance,
          notes,
          created_by,
          created_at
        )
        VALUES (
          $1,
          $2,
          $3,
          NOW(),
          'PAYMENT_NOTIFICATION',
          $4,
          $5,
          $6,
          $7,
          $8,
          NOW()
        )
        RETURNING *
        `,
        [
          notification.credit_account_id,
          paymentAmount,
          payment_method,
          notificationId,
          previousBalance,
          0,
          "Full payment against payment notification",
          created_by
        ]
      );

      payment = paymentResult.rows[0];
      newBalance = 0;

      await client.query(
        `
        INSERT INTO ledger_entries (
          credit_account_id,
          entry_type,
          amount,
          previous_balance,
          new_balance,
          reference_type,
          reference_id,
          description,
          created_by,
          created_at
        )
        VALUES (
          $1,
          'PAYMENT',
          $2,
          $3,
          $4,
          'PAYMENT_NOTIFICATION',
          $5,
          'Full payment received through payment notification',
          $6,
          NOW()
        )
        `,
        [
          notification.credit_account_id,
          paymentAmount,
          previousBalance,
          newBalance,
          notificationId,
          created_by
        ]
      );

      await client.query(
        `
        UPDATE credit_accounts
        SET
          current_balance = $1,
          updated_at = NOW()
        WHERE id = $2
        `,
        [
          newBalance,
          notification.credit_account_id
        ]
      );
    }


    /*
    |--------------------------------------------------------------------------
    | PAY_PARTIAL
    |--------------------------------------------------------------------------
    */
    if (response_type === "PAY_PARTIAL") {

      const paymentAmount = Number(partial_amount);

      if (paymentAmount > previousBalance) {
        await client.query("ROLLBACK");

        return res.status(400).json({
          message: "Partial payment cannot exceed outstanding balance",
          outstanding_balance: previousBalance
        });
      }

      newBalance = previousBalance - paymentAmount;

      const paymentResult = await client.query(
        `
        INSERT INTO payments (
          credit_account_id,
          amount,
          payment_method,
          payment_date,
          reference_type,
          reference_id,
          previous_balance,
          new_balance,
          notes,
          created_by,
          created_at
        )
        VALUES (
          $1,
          $2,
          $3,
          NOW(),
          'PAYMENT_NOTIFICATION',
          $4,
          $5,
          $6,
          $7,
          $8,
          NOW()
        )
        RETURNING *
        `,
        [
          notification.credit_account_id,
          paymentAmount,
          payment_method,
          notificationId,
          previousBalance,
          newBalance,
          "Partial payment against payment notification",
          created_by
        ]
      );

      payment = paymentResult.rows[0];

      await client.query(
        `
        INSERT INTO ledger_entries (
          credit_account_id,
          entry_type,
          amount,
          previous_balance,
          new_balance,
          reference_type,
          reference_id,
          description,
          created_by,
          created_at
        )
        VALUES (
          $1,
          'PAYMENT',
          $2,
          $3,
          $4,
          'PAYMENT_NOTIFICATION',
          $5,
          'Partial payment received through payment notification',
          $6,
          NOW()
        )
        `,
        [
          notification.credit_account_id,
          paymentAmount,
          previousBalance,
          newBalance,
          notificationId,
          created_by
        ]
      );

      await client.query(
        `
        UPDATE credit_accounts
        SET
          current_balance = $1,
          updated_at = NOW()
        WHERE id = $2
        `,
        [
          newBalance,
          notification.credit_account_id
        ]
      );
    }


    /*
    |--------------------------------------------------------------------------
    | PAY_TOMORROW
    |--------------------------------------------------------------------------
    | Promise only.
    | Outstanding balance remains unchanged.
    |--------------------------------------------------------------------------
    */
    if (response_type === "PAY_TOMORROW") {

      const tomorrow = new Date();

      tomorrow.setDate(tomorrow.getDate() + 1);

      const tomorrowDate =
        tomorrow.toISOString().split("T")[0];

      await client.query(
        `
        INSERT INTO payment_notification_responses (
          payment_notification_id,
          response_type,
          partial_amount,
          promised_date,
          responded_at,
          created_by
        )
        VALUES (
          $1,
          $2,
          NULL,
          $3,
          NOW(),
          $4
        )
        `,
        [
          notificationId,
          response_type,
          tomorrowDate,
          created_by
        ]
      );

      promised_date = tomorrowDate;
    }


    /*
    |--------------------------------------------------------------------------
    | PAY_ON_DATE
    |--------------------------------------------------------------------------
    */
    if (response_type === "PAY_ON_DATE") {

      await client.query(
        `
        INSERT INTO payment_notification_responses (
          payment_notification_id,
          response_type,
          partial_amount,
          promised_date,
          responded_at,
          created_by
        )
        VALUES (
          $1,
          $2,
          NULL,
          $3,
          NOW(),
          $4
        )
        `,
        [
          notificationId,
          response_type,
          promised_date,
          created_by
        ]
      );
    }


    /*
    |--------------------------------------------------------------------------
    | PAY_NOW / PAY_PARTIAL response record
    |--------------------------------------------------------------------------
    */
    if (
      response_type === "PAY_NOW" ||
      response_type === "PAY_PARTIAL"
    ) {

      await client.query(
        `
        INSERT INTO payment_notification_responses (
          payment_notification_id,
          response_type,
          partial_amount,
          promised_date,
          responded_at,
          created_by
        )
        VALUES (
          $1,
          $2,
          $3,
          NULL,
          NOW(),
          $4
        )
        `,
        [
          notificationId,
          response_type,
          response_type === "PAY_PARTIAL"
            ? Number(partial_amount)
            : null,
          created_by
        ]
      );
    }


    /*
    |--------------------------------------------------------------------------
    | Mark notification as RESPONDED
    |--------------------------------------------------------------------------
    */
    await client.query(
      `
      UPDATE payment_notifications
      SET
        status = 'RESPONDED',
        updated_at = NOW()
      WHERE id = $1
      `,
      [notificationId]
    );

    await client.query("COMMIT");

    return res.status(200).json({
      message: "Payment notification response recorded successfully",

      response: {
        notification_id: notificationId,
        response_type,
        partial_amount:
          response_type === "PAY_PARTIAL"
            ? Number(partial_amount)
            : null,
        promised_date:
          response_type === "PAY_TOMORROW" ||
          response_type === "PAY_ON_DATE"
            ? promised_date
            : null
      },

      payment,

      balance: {
        previous_balance: previousBalance,
        new_balance: newBalance
      }
    });

  } catch (error) {

    await client.query("ROLLBACK");

    console.error(
      "respondToPaymentNotification error:",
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

/*
|--------------------------------------------------------------------------
| RECORD ORDER PAYMENT
|--------------------------------------------------------------------------
| POST /api/payments/orders/:orderId
|
| Used for order-level payments such as UPI.
|
| Body:
| {
|   "payment_method": "UPI",
|   "amount": 840,
|   "transaction_reference": "UPI-TXN-123456",
|   "created_by": null
| }
|--------------------------------------------------------------------------
*/

const recordOrderPayment = (req, res) => saveOrderPayment(req, res, false);
const confirmExternalOrderPayment = (req, res) => saveOrderPayment(req, res, true);

function lockTransferReference(client, reference) {
  return client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [reference]);
}

const saveOrderPayment = async (req, res, external) => {

  const { orderId } = req.params;

  const {
    payment_method: requestedMethod,
    payment_amount: amount,
    transaction_reference: reference = null
  } = req.body;

  const userId = req.user?.userId;
  const payment_method = external ? "UPI" : requestedMethod;
  const transaction_reference = typeof reference === "string" ? reference.trim() || null : null;

  let client;
  let transactionStarted = false;

  try {

    // Validate authenticated user
    if (!userId) {
      return res.status(401).json({
        message: "Authenticated user ID is required"
      });
    }

    // Validate order ID
    if (!orderId) {
      return res.status(400).json({
        message: "Order ID is required"
      });
    }

    if (external && req.user.role !== "DEALER") {
      return res.status(403).json({ message: "Distributor access required" });
    }
    if (external && (!transaction_reference || transaction_reference.length > 100 || /^DEMO-/i.test(transaction_reference))) {
      return res.status(400).json({ message: "Enter the UPI transaction reference from the settled transfer." });
    }

    // Validate payment method
    if (!payment_method) {
      return res.status(400).json({
        message: "payment_method is required"
      });
    }

    // Validate payment amount
    const paymentAmount = Number(amount);

    if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
      return res.status(400).json({
        message: "Payment amount must be greater than zero"
      });
    }

    client = await pool.connect();

    await client.query("BEGIN");
    transactionStarted = true;

    // Lock and retrieve order
    const orderResult = await client.query(
      `
      SELECT
        o.id,
        o.order_number,
        o.total_amount,
        o.payment_method,
        o.payment_status,
        o.status
      FROM orders o
      ${external ? "INNER JOIN dealers d ON d.id = o.dealer_id" : "INNER JOIN shops s ON s.id = o.shop_id"}
      WHERE o.id = $1
        AND ${external ? "d.owner_user_id = $2 AND d.verification_status = 'VERIFIED'" : "s.owner_user_id = $2"}
      FOR UPDATE OF o
      `,
      [orderId, userId]
    );

    if (orderResult.rows.length === 0) {

      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(404).json({
        message: "Order not found"
      });
    }

    const order = orderResult.rows[0];

    if (order.status === "CANCELLED") {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(409).json({ message: "Cancelled orders cannot be paid" });
    }

    if (external && !["DELIVERED", "COMPLETED"].includes(order.status)) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(409).json({ message: "Confirm external payment after the shopkeeper receives the order." });
    }

    // Validate payment method
    if (order.payment_method !== payment_method) {

      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: "Payment method does not match the order"
      });
    }

    // Prevent duplicate payment
    if (order.payment_status === "PAID") {

      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(409).json({
        message: "Order payment has already been completed"
      });
    }

    // Prevent transaction reference reuse
    if (transaction_reference) {
      await lockTransferReference(client, transaction_reference);

      const existingTransaction = await client.query(
        `
        SELECT id
        FROM order_payments
        WHERE transaction_reference = $1
        UNION ALL
        SELECT id FROM payments WHERE reference_type = 'REMINDER_RESPONSE' AND notes = $1
        LIMIT 1
        `,
        [transaction_reference]
      );

      if (existingTransaction.rows.length > 0) {

        await client.query("ROLLBACK");
        transactionStarted = false;

        return res.status(409).json({
          message: "Transaction reference has already been used"
        });
      }
    }

    // Validate payment amount
    const orderAmount = Number(order.total_amount);

    if (paymentAmount !== orderAmount) {

      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: "Payment amount must exactly match the order total",
        order_total: orderAmount,
        payment_amount: paymentAmount
      });
    }

    // Insert payment
    const paymentResult = await client.query(
      `
      INSERT INTO order_payments (
        order_id,
        payment_method,
        amount,
        payment_status,
        transaction_reference,
        paid_at,
        created_by,
        created_at,
        updated_at
      )
      VALUES (
        $1, $2, $3, 'PAID', $4, NOW(), $5, NOW(), NOW()
      )
      RETURNING *
      `,
      [
        orderId,
        payment_method,
        paymentAmount,
        transaction_reference,
        userId
      ]
    );

    // Update order
    await client.query(
      `
      UPDATE orders
      SET
        payment_status = 'PAID',
        updated_at = NOW()
      WHERE id = $1
      `,
      [orderId]
    );

    await client.query("COMMIT");
    transactionStarted = false;

    return res.status(201).json({
      message: external ? "External UPI payment confirmed" : "Order payment recorded successfully",

      payment: paymentResult.rows[0],

      order: {
        id: order.id,
        order_number: order.order_number,
        total_amount: orderAmount,
        payment_method,
        payment_status: "PAID"
      }
    });

  } catch (error) {

    if (client && transactionStarted) {
      await client.query("ROLLBACK");
      transactionStarted = false;
    }

    if (error.code === "23505" && error.constraint === "order_payments_transaction_reference_unique") {
      return res.status(409).json({ message: "Transaction reference has already been used" });
    }
    console.error("recordOrderPayment error:", error);

    return res.status(500).json({
      message: "Failed to record order payment"
    });

  } finally {

    if (client) {
      client.release();
    }

  }
};

// ============================================================
// GET SHOPKEEPER PAYMENT HISTORY
// GET /api/payments/orders/history
// ============================================================

const getShopkeeperPaymentHistory = async (req, res) => {
  try {
    const userId = req.user?.userId;

    if (!userId) {
      return res.status(401).json({
        message: "Authenticated user ID is required"
      });
    }

    const result = await pool.query(
      `
      SELECT
        op.id AS payment_id,
        op.order_id,
        o.order_number,
        o.total_amount AS order_amount,
        op.payment_method,
        op.amount AS payment_amount,
        op.payment_status,
        op.transaction_reference,
        op.paid_at,
        op.created_at

      FROM order_payments op

      INNER JOIN orders o
        ON o.id = op.order_id

      INNER JOIN shops s
        ON s.id = o.shop_id

      WHERE s.owner_user_id = $1

      ORDER BY op.created_at DESC
      `,
      [userId]
    );

    return res.status(200).json({
      message: "Payment history retrieved successfully",
      total_payments: result.rows.length,
      payments: result.rows
    });

  } catch (error) {
    console.error(
      "getShopkeeperPaymentHistory error:",
      error
    );

    return res.status(500).json({
      message: "Failed to retrieve payment history"
    });
  }
};
/*
|--------------------------------------------------------------------------
| GENERATE PAYMENT RECEIPT PDF
|--------------------------------------------------------------------------
| GET /api/payments/account/:creditAccountId/receipts/:paymentId/pdf
|--------------------------------------------------------------------------
*/

const generatePaymentReceiptPdf = async (req, res) => {
  try {
    const { creditAccountId, paymentId } = req.params;

    const result = await pool.query(
      `
      SELECT
        p.id AS payment_id,
        p.credit_account_id,
        p.amount,
        p.payment_method,
        p.payment_date,
        p.reference_type,
        p.reference_id,
        p.previous_balance,
        p.new_balance,
        p.notes,
        p.created_at,

        ca.dealer_shopkeeper_id,
        ca.current_balance,
        ca.status AS account_status,

        ds.dealer_id,
        ds.shop_id

      FROM payments p

      INNER JOIN credit_accounts ca
        ON ca.id = p.credit_account_id

      INNER JOIN dealer_shopkeepers ds
        ON ds.id = ca.dealer_shopkeeper_id

      WHERE p.id = $1
        AND p.credit_account_id = $2
      `,
      [paymentId, creditAccountId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Payment record not found"
      });
    }

    const payment = result.rows[0];

    const PDFDocument = require("pdfkit");

    const doc = new PDFDocument({
      size: "A4",
      margin: 50
    });

    const receiptNumber = `PAY-${payment.payment_id}`;

    res.setHeader(
      "Content-Type",
      "application/pdf"
    );

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${receiptNumber}.pdf"`
    );

    doc.pipe(res);

    // Header
    doc
      .fontSize(22)
      .font("Helvetica-Bold")
      .text("PAYMENT RECEIPT", {
        align: "center"
      });

    doc.moveDown();

    doc
      .fontSize(11)
      .font("Helvetica")
      .text("B2B Distribution Platform", {
        align: "center"
      });

    doc.moveDown(2);

    // Receipt information
    doc
      .font("Helvetica-Bold")
      .fontSize(12)
      .text("Receipt Information");

    doc.moveDown();

    doc
      .font("Helvetica")
      .fontSize(10)
      .text(`Receipt Number: ${receiptNumber}`)
      .text(`Payment ID: ${payment.payment_id}`)
      .text(
        `Payment Date: ${new Date(
          payment.payment_date
        ).toLocaleString("en-IN")}`
      );

    doc.moveDown();

    // Account information
    doc
      .font("Helvetica-Bold")
      .fontSize(12)
      .text("Account Information");

    doc.moveDown();

    doc
      .font("Helvetica")
      .fontSize(10)
      .text(`Credit Account ID: ${payment.credit_account_id}`)
      .text(`Dealer ID: ${payment.dealer_id}`)
      .text(`Shop ID: ${payment.shop_id}`)
      .text(`Account Status: ${payment.account_status}`);

    doc.moveDown();

    // Payment details
    doc
      .font("Helvetica-Bold")
      .fontSize(12)
      .text("Payment Details");

    doc.moveDown();

    doc
      .font("Helvetica")
      .fontSize(10)
      .text(
        `Amount Paid: Rs. ${Number(payment.amount).toFixed(2)}`
      )
      .text(`Payment Method: ${payment.payment_method}`)
      .text(`Reference Type: ${payment.reference_type || "N/A"}`)
      .text(`Reference ID: ${payment.reference_id || "N/A"}`)
      .text(`Previous Balance: Rs. ${Number(payment.previous_balance).toFixed(2)}`)
      .text(`Remaining Balance: Rs. ${Number(payment.new_balance).toFixed(2)}`);

    if (payment.notes) {
      doc.moveDown();
      doc.text(`Notes: ${payment.notes}`);
    }

    doc.moveDown(3);

    doc
      .font("Helvetica-Bold")
      .fontSize(11)
      .text("Payment recorded successfully.", {
        align: "center"
      });

    doc
      .font("Helvetica")
      .fontSize(9)
      .text("This is a system-generated payment receipt.", {
        align: "center"
      });

    doc.end();

  } catch (error) {
    console.error("generatePaymentReceiptPdf error:", error);

    if (!res.headersSent) {
      return res.status(500).json({
        message: "Failed to generate payment receipt",
        error: error.message
      });
    }
  }
};
/*
|--------------------------------------------------------------------------
| GET PAYMENT DASHBOARD METRICS
|--------------------------------------------------------------------------
| GET /api/payments/account/:creditAccountId/metrics
|--------------------------------------------------------------------------
*/

const getPaymentDashboardMetrics = async (req, res) => {
  const { creditAccountId } = req.params;

  try {
    // 1. Validate credit account
    const accountResult = await pool.query(
      `
      SELECT id
      FROM credit_accounts
      WHERE id = $1
      `,
      [creditAccountId]
    );

    if (accountResult.rows.length === 0) {
      return res.status(404).json({
        message: "Credit account not found"
      });
    }

    // 2. Payment summary
    const summaryResult = await pool.query(
      `
      SELECT
        COUNT(*)::INTEGER AS total_payments,

        COUNT(*)::INTEGER AS successful_payments,

        COALESCE(SUM(amount), 0) AS total_amount_collected

      FROM payments
      WHERE credit_account_id = $1
      `,
      [creditAccountId]
    );

    // 3. Payment method breakdown
    const methodResult = await pool.query(
      `
      SELECT
        UPPER(payment_method) AS payment_method,
        COUNT(*)::INTEGER AS payment_count,
        COALESCE(SUM(amount), 0) AS total_amount

      FROM payments
      WHERE credit_account_id = $1

      GROUP BY UPPER(payment_method)

      ORDER BY total_amount DESC
      `,
      [creditAccountId]
    );

    // 4. Pending payment reminders
    const reminderResult = await pool.query(
      `
      SELECT
        COUNT(*)::INTEGER AS pending_reminders

      FROM payment_notifications

      WHERE credit_account_id = $1
      AND status = 'SCHEDULED'
      `,
      [creditAccountId]
    );

    return res.status(200).json({
      message: "Payment dashboard metrics retrieved successfully",

      metrics: {
        ...summaryResult.rows[0],

        pending_reminders:
          reminderResult.rows[0].pending_reminders
      },

      payment_methods: methodResult.rows
    });

  } catch (error) {
    console.error(
      "getPaymentDashboardMetrics error:",
      error
    );

    return res.status(500).json({
      message: "Failed to retrieve payment dashboard metrics",
      error: error.message
    });
  }
};
/*
|--------------------------------------------------------------------------
| GET MY CREDIT ACCOUNTS
|--------------------------------------------------------------------------
| GET /api/payments/my-accounts
|--------------------------------------------------------------------------
*/

const getMyCreditAccounts = async (req, res) => {
  try {
    // Identify the authenticated shopkeeper
    const userId = req.user?.userId;

    if (!userId) {
      return res.status(401).json({
        message: "Authentication required"
      });
    }

    const result = await pool.query(
      `
      SELECT
        ca.id AS credit_account_id,
        ca.current_balance,
        ca.status AS account_status,

        ds.id AS dealer_shopkeeper_id,
        ds.dealer_id,
        ds.shop_id,
        ds.credit_limit,
        (SELECT COALESCE(SUM(o.total_amount),0) FROM orders o
          WHERE o.dealer_id=ds.dealer_id AND o.shop_id=ds.shop_id AND o.payment_method='CREDIT'
            AND o.status IN ('CONFIRMED','DELIVERY_ASSIGNED','OUT_FOR_DELIVERY','DELIVERY_ATTEMPTED','DELIVERY_FAILED')) AS reserved_credit,
        ds.payment_terms,

        d.business_name AS distributor_name

      FROM shops s

      INNER JOIN dealer_shopkeepers ds
        ON ds.shop_id = s.id

      INNER JOIN dealers d
        ON d.id = ds.dealer_id

      INNER JOIN credit_accounts ca
        ON ca.dealer_shopkeeper_id = ds.id

      WHERE s.owner_user_id = $1
        AND s.status = 'ACTIVE'
        AND ds.status = 'ACTIVE'
        AND ca.status = 'ACTIVE'

      ORDER BY d.business_name ASC
      `,
      [userId]
    );

    return res.status(200).json({
      message: "Credit accounts retrieved successfully",
      count: result.rows.length,
      accounts: result.rows.map((account) => ({
        ...account,
        credit_limit: Number(account.credit_limit || 0),
        current_balance: Number(account.current_balance || 0),
        reserved_credit: Number(account.reserved_credit || 0),
        available_credit: Math.max(
          Number(account.credit_limit || 0) -
          Number(account.current_balance || 0) - Number(account.reserved_credit || 0),
          0
        )
      }))
    });

  } catch (error) {
    console.error("getMyCreditAccounts error:", error);

    return res.status(500).json({
      message: "Failed to retrieve credit accounts",
      error: error.message
    });
  }
};
/*
|--------------------------------------------------------------------------
| EXPORTS
|--------------------------------------------------------------------------
*/
module.exports = {
  getCreditAccount,
  getLedger,
  recordPayment,
  confirmReminderPayment,
  schedulePaymentNotification,
  getPaymentNotifications,
  respondToPaymentNotification,
  recordOrderPayment,
  confirmExternalOrderPayment,
  getShopkeeperPaymentHistory,
  generatePaymentReceiptPdf,
  getPaymentDashboardMetrics,
  getMyCreditAccounts

};
