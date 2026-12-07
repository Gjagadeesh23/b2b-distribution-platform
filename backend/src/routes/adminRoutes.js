const express = require("express");

const authenticate = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");

const {
  getPendingDealers,
 updateDealerVerification

} = require("../controllers/adminController");

const router = express.Router();

// Get dealers awaiting verification.
// Only authenticated administrators can access this endpoint.
router.get(
  "/pending-dealers",
  authenticate,
  authorizeRoles("ADMIN"),
  getPendingDealers
);
router.patch(
  "/dealers/:dealerId/verification",
  authenticate,
  authorizeRoles("ADMIN"),
  updateDealerVerification
);

module.exports = router;