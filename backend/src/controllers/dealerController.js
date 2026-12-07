const pool = require("../config/db");
const bcrypt = require("bcrypt");

// Register a new dealer
const registerDealer = async (req, res) => {
  const {
    phone,
    email,
    password,
    business_name,
    business_phone,
    address_line1,
    address_line2,
    city,
    state,
    pincode,
    gst_number
  } = req.body;

  // 1. Validate required fields
  if (
    !phone ||
    !password ||
    !business_name ||
    !business_phone ||
    !address_line1 ||
    !city ||
    !state ||
    !pincode
  ) {
    return res.status(400).json({
      message: "Please provide all required dealer details."
    });
  }

  if (typeof password !== "string" || password.length < 8) {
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

  if (
    typeof phone !== "string" ||
    typeof business_phone !== "string" ||
    typeof pincode !== "string"
  ) {
    return res.status(400).json({
      message: "Phone numbers and pincode must be strings."
    });
  }

  let client;

  try {
    client = await pool.connect();

    await client.query("BEGIN");

    // 2. Check whether the phone or email already exists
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
      [phone.trim(), email?.trim() || null]
    );

    if (existingUser.rows.length > 0) {
      await client.query("ROLLBACK");

      return res.status(409).json({
        message: "A user with this phone number or email already exists."
      });
    }

    // 3. Hash the password
    const passwordHash = await bcrypt.hash(password, 12);

    // 4. Create the user account
    const userResult = await client.query(
      `
      INSERT INTO users (
        phone,
        email,
        password_hash,
        role,
        status
      )
      VALUES ($1, $2, $3, 'DEALER', 'ACTIVE')
      RETURNING id, phone, email, role, status
      `,
      [
        phone.trim(),
        email?.trim() || null,
        passwordHash
      ]
    );

    const user = userResult.rows[0];

    // 5. Create the dealer business profile
    const dealerResult = await client.query(
      `
      INSERT INTO dealers (
        owner_user_id,
        business_name,
        business_phone,
        address_line1,
        address_line2,
        city,
        state,
        pincode,
        verification_status,
        gst_number
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, 'PENDING', $9
      )
      RETURNING
        id,
        owner_user_id,
        business_name,
        business_phone,
        address_line1,
        address_line2,
        city,
        state,
        pincode,
        verification_status,
        gst_number
      `,
      [
        user.id,
        business_name.trim(),
        business_phone.trim(),
        address_line1.trim(),
        address_line2?.trim() || null,
        city.trim(),
        state.trim(),
        pincode.trim(),
        gst_number?.trim() || null
      ]
    );

    const dealer = dealerResult.rows[0];

    // 6. Commit both records together
    await client.query("COMMIT");

    return res.status(201).json({
      message: "Dealer registered successfully. Verification is pending.",
      user,
      dealer
    });

  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error("Dealer registration error:", error);

    if (error.code === "23505") {
      return res.status(409).json({
        message: "A user with these details already exists."
      });
    }

    return res.status(500).json({
      message: "Failed to register dealer."
    });

  } finally {
    if (client) {
      client.release();
    }
  }
};

module.exports = {
  registerDealer
};