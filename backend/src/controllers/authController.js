const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const pool = require("../config/db");
const { OAuth2Client } = require("google-auth-library");

const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID
);
// ============================================================
// LOGIN
// ============================================================

const login = async (req, res) => {
  try {
    const { identifier, password } = req.body;

    // --------------------------------------------------------
    // Validate input
    // --------------------------------------------------------

    if (!identifier || !password) {
      return res.status(400).json({
        message: "identifier and password are required"
      });
    }

    const result = await pool.query(
      `
      SELECT
        id,
        phone,
        email,
        password_hash,
        role,
        status
      FROM users
      WHERE phone = $1
         OR LOWER(email) = LOWER($1)
      LIMIT 1
      `,
      [identifier]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        message: "Invalid credentials"
      });
    }

    const user = result.rows[0];

    // --------------------------------------------------------
    // Check account status
    // --------------------------------------------------------

    if (user.status !== "ACTIVE") {
      return res.status(403).json({
        message: "User account is not active",
        status: user.status
      });
    }

    // --------------------------------------------------------
    // Verify password
    // --------------------------------------------------------

    const passwordMatches = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!passwordMatches) {
      return res.status(401).json({
        message: "Invalid credentials"
      });
    }

    // --------------------------------------------------------
    // JWT secret
    // --------------------------------------------------------

    if (!process.env.JWT_SECRET) {
      console.error("JWT_SECRET is not configured");

      return res.status(500).json({
        message: "Authentication configuration error"
      });
    }

    // --------------------------------------------------------
    // Create JWT
    // --------------------------------------------------------

    const token = jwt.sign(
      {
        userId: user.id,
        role: user.role
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "1d"
      }
    );

    // --------------------------------------------------------
    // Response
    // --------------------------------------------------------

    return res.status(200).json({
      message: "Login successful",

      token,

      user: {
        id: user.id,
        phone: user.phone,
        email: user.email,
        role: user.role,
        status: user.status
      }
    });

  } catch (error) {

    console.error("Login Error:", error);

    return res.status(500).json({
      message: "Internal server error"
    });
  }
};

// ============================================================
// GOOGLE LOGIN
// ============================================================

const googleLogin = async (req, res) => {
  try {
    const { credential } = req.body;

    if (!credential) {
      return res.status(400).json({
        message: "Google credential is required."
      });
    }

    if (!process.env.GOOGLE_CLIENT_ID) {
      return res.status(500).json({
        message: "Google authentication is not configured."
      });
    }

    // Verify Google ID token
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID
    });

    const payload = ticket.getPayload();

    if (!payload || !payload.email || payload.email_verified !== true) {
      return res.status(401).json({
        message: "Google email verification failed."
      });
    }

    const email = payload.email.toLowerCase();

    // Find an existing registered account
    const result = await pool.query(
      `
      SELECT
        id,
        phone,
        email,
        role,
        status
      FROM users
      WHERE LOWER(email) = LOWER($1)
      LIMIT 1
      `,
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "No account found with this Google email. Please register first."
      });
    }

    const user = result.rows[0];

    // Check account status
    if (user.status !== "ACTIVE") {
      return res.status(403).json({
        message: "User account is not active.",
        status: user.status
      });
    }

    // Check JWT configuration
    if (!process.env.JWT_SECRET) {
      return res.status(500).json({
        message: "Authentication configuration error."
      });
    }

    // Generate application JWT
    const token = jwt.sign(
      {
        userId: user.id,
        role: user.role
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "1d"
      }
    );

    return res.status(200).json({
      message: "Google login successful.",
      token,
      user: {
        id: user.id,
        phone: user.phone,
        email: user.email,
        role: user.role,
        status: user.status
      }
    });

  } catch (error) {
    console.error("Google Login Error:", error.message);

    return res.status(401).json({
      message: "Google authentication failed."
    });
  }
};

const getCurrentUser = async (req, res) => {
  try {
    const result = await pool.query(
      `
      SELECT
        u.id,
        u.phone,
        u.email,
        u.role,
        u.status,
        u.created_at,
        u.updated_at,
        (
          SELECT s.id
          FROM shops s
          WHERE s.owner_user_id = u.id
          LIMIT 1
        ) AS shop_id
      FROM users u
      WHERE u.id = $1
      `,
      [req.user.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "User not found"
      });
    }

    const user = result.rows[0];

    if (user.status !== "ACTIVE") {
      return res.status(403).json({
        message: "User account is not active"
      });
    }

    return res.status(200).json({
      message: "Authenticated user retrieved successfully",
      user
    });

  } catch (error) {
    console.error("Get Current User Error:", error);

    return res.status(500).json({
      message: "Internal server error"
    });
  }
};
module.exports = {
  login,
  googleLogin,
  getCurrentUser
};
