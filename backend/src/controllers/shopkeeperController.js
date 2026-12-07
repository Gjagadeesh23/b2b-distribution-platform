const pool = require("../config/db");
const bcrypt = require("bcrypt");

// Register a new shopkeeper
const registerShopkeeper = async (req, res) => {
  const {
    phone,
    email,
    password,
    shop_name,
    address_line1,
    address_line2,
    city,
    state,
    pincode,
    gst_number
  } = req.body;

  // Validate required fields
  if (
    !phone ||
    !password ||
    !shop_name ||
    !address_line1 ||
    !city ||
    !state ||
    !pincode
  ) {
    return res.status(400).json({
      message: "Please provide all required shopkeeper details."
    });
  }

  if (
    typeof phone !== "string" ||
    typeof pincode !== "string" ||
    typeof password !== "string"
  ) {
    return res.status(400).json({
      message: "Phone, pincode and password must be valid strings."
    });
  }

  if (password.length < 8) {
    return res.status(400).json({
      message: "Password must contain at least 8 characters."
    });
  }

  if (
    email !== undefined &&
    email !== null &&
    typeof email !== "string"
  ) {
    return res.status(400).json({
      message: "Email must be a string."
    });
  }

  let client;

  try {
    client = await pool.connect();

    await client.query("BEGIN");

    // Check existing user
    const existingUser = await client.query(
      `
      SELECT id
      FROM users
      WHERE phone = $1
         OR (
           $2::varchar IS NOT NULL
           AND LOWER(email) = LOWER($2)
         )
      LIMIT 1
      `,
      [
        phone.trim(),
        email?.trim() || null
      ]
    );

    if (existingUser.rows.length > 0) {
      await client.query("ROLLBACK");

      return res.status(409).json({
        message: "A user with this phone number or email already exists."
      });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 12);

    // Create user
    const userResult = await client.query(
      `
      INSERT INTO users (
        phone,
        email,
        password_hash,
        role,
        status
      )
      VALUES ($1, $2, $3, 'SHOPKEEPER', 'ACTIVE')
      RETURNING id, phone, email, role, status
      `,
      [
        phone.trim(),
        email?.trim() || null,
        passwordHash
      ]
    );

    const user = userResult.rows[0];

    // Create shop profile
    const shopResult = await client.query(
      `
      INSERT INTO shops (
        owner_user_id,
        shop_name,
        phone,
        address_line1,
        address_line2,
        city,
        state,
        pincode,
        gst_number
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *
      `,
      [
        user.id,
        shop_name.trim(),
        phone.trim(),
        address_line1.trim(),
        address_line2?.trim() || null,
        city.trim(),
        state.trim(),
        pincode.trim(),
        gst_number?.trim() || null
      ]
    );

    const shop = shopResult.rows[0];

    await client.query("COMMIT");

    return res.status(201).json({
      message: "Shopkeeper registered successfully.",
      user,
      shop
    });

  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error("Shopkeeper registration error:", error);

    if (error.code === "23505") {
      return res.status(409).json({
        message: "A user with these details already exists."
      });
    }

    return res.status(500).json({
      message: "Failed to register shopkeeper."
    });

  } finally {
    if (client) {
      client.release();
    }
  }
};

module.exports = {
  registerShopkeeper
};