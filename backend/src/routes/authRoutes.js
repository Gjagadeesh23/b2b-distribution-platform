const express = require("express");

const {
  login,
  googleLogin,
  getCurrentUser
} = require("../controllers/authController");

const router = express.Router();

const authenticate = require("../middleware/authMiddleware");

router.post("/login", login);

router.post("/login/google", googleLogin);
router.get(
  "/me",
  authenticate,
  getCurrentUser
);

const { getProfile, updateProfile } = require('../controllers/profileController');
router.get('/profile', authenticate, getProfile);
router.patch('/profile', authenticate, updateProfile);

module.exports = router;