const pool = require('../config/db');
const bcrypt = require('bcrypt');

async function getProfile(req, res) {
  try {
    const result = await pool.query(
      `SELECT id, email, phone, role, status, created_at FROM users WHERE id = $1 AND status = 'ACTIVE'`,
      [req.user.userId]
    );
    const user = result.rows[0];
    if (!user) return res.status(403).json({ message: 'Active account required' });
    let business = null;
    if (user.role === 'DEALER') {
      const result = await pool.query(`SELECT business_name AS name, business_phone AS phone, address_line1, address_line2, city, state, pincode, gst_number, verification_status FROM dealers WHERE owner_user_id = $1 LIMIT 1`, [user.id]);
      business = result.rows[0] || null;
    } else if (user.role === 'SHOPKEEPER') {
      const result = await pool.query(`SELECT shop_name AS name, phone, address_line1, city, state, pincode, gst_number FROM shops WHERE owner_user_id = $1 LIMIT 1`, [user.id]);
      business = result.rows[0] || null;
    }
    return res.json({ user, business });
  } catch {
    return res.status(500).json({ message: 'Unable to load profile' });
  }
}

async function updateProfile(req, res) {
  const { email, phone, current_password: currentPassword, new_password: newPassword } = req.body;
  if (typeof email !== 'string' || email.length > 255 || (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) || typeof phone !== 'string' || phone.trim().length > 15 || !/^\+?[0-9]{7,15}$/.test(phone.trim())) {
    return res.status(400).json({ message: 'Enter a valid email and phone number (7–15 digits)' });
  }
  if (typeof currentPassword !== 'string' || !currentPassword || Buffer.byteLength(currentPassword, 'utf8') > 72) {
    return res.status(400).json({ message: 'Enter your current password to save changes' });
  }
  if (newPassword !== undefined && (typeof newPassword !== 'string' || newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72)) {
    return res.status(400).json({ message: 'New password must have at least 8 characters and at most 72 UTF-8 bytes' });
  }
  try {
    const result = await pool.query(`SELECT password_hash FROM users WHERE id = $1 AND status = 'ACTIVE'`, [req.user.userId]);
    const existing = result.rows[0];
    if (!existing || !await bcrypt.compare(currentPassword, existing.password_hash)) {
      return res.status(400).json({ message: 'Current password is incorrect' });
    }
    const hash = newPassword === undefined ? existing.password_hash : await bcrypt.hash(newPassword, 12);
    const updated = await pool.query(
      `UPDATE users SET email = $1, phone = $2, password_hash = $3, updated_at = NOW()
       WHERE id = $4 AND status = 'ACTIVE' AND password_hash = $5 RETURNING id, email, phone, role, status, created_at`,
      [email.trim().toLowerCase() || null, phone.trim(), hash, req.user.userId, existing.password_hash]
    );
    if (!updated.rowCount) return res.status(409).json({ message: 'Account changed. Reload and try again.' });
    return res.json({ message: 'Profile updated successfully', user: updated.rows[0] });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ message: 'This email or phone is already registered' });
    return res.status(500).json({ message: 'Unable to save profile' });
  }
}

module.exports = { getProfile, updateProfile };
