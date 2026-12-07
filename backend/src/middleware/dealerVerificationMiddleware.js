const pool = require("../config/db");

const dealerVerificationMiddleware = async (req, res, next) => {
  try {
    // Ensure the user is authenticated.
    if (!req.user) {
      return res.status(401).json({
        message: "Authentication required."
      });
    }

    // Only dealers can pass this middleware.
    if (req.user.role !== "DEALER") {
      return res.status(403).json({
        message: "Only dealer accounts can access this resource."
      });
    }

    // Find the dealer profile associated with the logged-in user.
    const result = await pool.query(
      `SELECT id, verification_status
       FROM dealers
       WHERE owner_user_id = $1`,
      [req.user.userId]
    );

    if (result.rows.length === 0) {
      return res.status(403).json({
        message: "No dealer profile found for this account."
      });
    }

    const dealer = result.rows[0];

    // Handle each verification status separately.
    if (dealer.verification_status === "PENDING") {
      return res.status(403).json({
        message: "Your dealer account is awaiting verification.",
        verification_status: "PENDING"
      });
    }

    if (dealer.verification_status === "REJECTED") {
      return res.status(403).json({
        message: "Your dealer verification has been rejected.",
        verification_status: "REJECTED"
      });
    }

    if (dealer.verification_status === "SUSPENDED") {
      return res.status(403).json({
        message: "Your dealer account has been suspended.",
        verification_status: "SUSPENDED"
      });
    }

    if (dealer.verification_status !== "VERIFIED") {
      return res.status(403).json({
        message: "Your dealer account cannot access this resource.",
        verification_status: dealer.verification_status
      });
    }

    // Make the verified dealer's information available to controllers.
    req.dealer = dealer;

    next();
  } catch (error) {
    console.error("Dealer verification middleware error:", error);

    return res.status(500).json({
      message: "Unable to verify dealer account."
    });
  }
};

module.exports = dealerVerificationMiddleware;