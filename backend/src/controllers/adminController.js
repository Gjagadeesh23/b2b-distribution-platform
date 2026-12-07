const pool = require("../config/db");

// Get all dealers awaiting verification
const getPendingDealers = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        d.id AS dealer_id,
        d.owner_user_id,
        d.business_name,
        d.business_phone,
        d.address_line1,
        d.address_line2,
        d.city,
        d.state,
        d.pincode,
        d.gst_number,
        d.verification_status,
        d.created_at,
        u.phone,
        u.email
      FROM dealers d
      INNER JOIN users u
        ON u.id = d.owner_user_id
      WHERE d.verification_status = 'PENDING'
      ORDER BY d.created_at ASC
    `);

    return res.status(200).json({
      message: "Pending dealers retrieved successfully",
      count: result.rows.length,
      dealers: result.rows
    });
  } catch (error) {
    console.error("Get pending dealers error:", error);

    return res.status(500).json({
      message: "Failed to retrieve pending dealers"
    });
  }
};

// Approve or reject a dealer registration
const updateDealerVerification = async (req, res) => {
  const { dealerId } = req.params;
  const { verification_status } = req.body;

  // Validate the requested status
  const allowedStatuses = ["VERIFIED", "REJECTED"];

  if (!allowedStatuses.includes(verification_status)) {
    return res.status(400).json({
      message: "Invalid verification status. Use VERIFIED or REJECTED."
    });
  }

  try {
    const result = await pool.query(
      `
      UPDATE dealers
      SET
        verification_status = $1,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
        AND verification_status = 'PENDING'
      RETURNING
        id AS dealer_id,
        business_name,
        verification_status,
        updated_at
      `,
      [verification_status, dealerId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Pending dealer not found or already processed."
      });
    }

    return res.status(200).json({
      message: `Dealer ${verification_status.toLowerCase()} successfully.`,
      dealer: result.rows[0]
    });
  } catch (error) {
    console.error("Update dealer verification error:", error);

    return res.status(500).json({
      message: "Failed to update dealer verification."
    });
  }
};

module.exports = {
  getPendingDealers,
  updateDealerVerification

};