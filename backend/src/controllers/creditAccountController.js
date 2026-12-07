const pool = require("../config/db");

// Get credit account by dealer shopkeeper ID
const getCreditAccountByShopkeeper = async (req, res) => {
    try {
        const { dealerShopkeeperId } = req.params;

        if (!dealerShopkeeperId) {
            return res.status(400).json({
                message: "dealerShopkeeperId is required"
            });
        }

        const result = await pool.query(
            `
            SELECT
                id,
                dealer_shopkeeper_id,
                current_balance,
                status,
                created_at,
                updated_at
            FROM credit_accounts
            WHERE dealer_shopkeeper_id = $1
            `,
            [dealerShopkeeperId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Credit account not found"
            });
        }

        return res.status(200).json({
            message: "Credit account retrieved successfully",
            creditAccount: result.rows[0]
        });

    } catch (error) {
        console.error("Get credit account error:", error);

        return res.status(500).json({
            message: "Failed to get credit account",
            error: error.message
        });
    }
};


// Get complete ledger for a credit account
const getCreditLedger = async (req, res) => {
    try {
        const { creditAccountId } = req.params;

        if (!creditAccountId) {
            return res.status(400).json({
                message: "creditAccountId is required"
            });
        }

        const accountResult = await pool.query(
            `
            SELECT
                id,
                dealer_shopkeeper_id,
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
            message: "Credit ledger retrieved successfully",
            creditAccount: accountResult.rows[0],
            entries: ledgerResult.rows
        });

    } catch (error) {
        console.error("Get credit ledger error:", error);

        return res.status(500).json({
            message: "Failed to get credit ledger",
            error: error.message
        });
    }
};


// Get payment history for a credit account
const getCreditPayments = async (req, res) => {
    try {
        const { creditAccountId } = req.params;

        if (!creditAccountId) {
            return res.status(400).json({
                message: "creditAccountId is required"
            });
        }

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

        const result = await pool.query(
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
                created_at
            FROM ledger_entries
            WHERE credit_account_id = $1
              AND entry_type = 'PAYMENT'
            ORDER BY created_at DESC
            `,
            [creditAccountId]
        );

        return res.status(200).json({
            message: "Payment history retrieved successfully",
            payments: result.rows
        });

    } catch (error) {
        console.error("Get credit payments error:", error);

        return res.status(500).json({
            message: "Failed to get payment history",
            error: error.message
        });
    }
};


module.exports = {
    getCreditAccountByShopkeeper,
    getCreditLedger,
    getCreditPayments
};