import { useEffect, useState } from "react";
import { useAuth } from "../context/authState";
import api from "../services/api";
import "./Profile.css";

export default function Profile() {
  const { updateUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadProfile() {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/auth/profile");
      setProfile(data);
      setEmail(data.user.email || "");
      setPhone(data.user.phone || "");
    } catch (error) {
      setError(error.response?.data?.message || "Unable to load your profile.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadProfile(); }, []);

  async function saveProfile(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (newPassword !== confirmation) {
      setError("New passwords must match.");
      return;
    }
    setSaving(true);
    try {
      const { data } = await api.patch("/auth/profile", {
        email, phone, current_password: currentPassword,
        ...(newPassword ? { new_password: newPassword } : {}),
      });
      setProfile(previous => ({ ...previous, user: data.user }));
      setEmail(data.user.email || "");
      setPhone(data.user.phone);
      updateUser(data.user);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmation("");
      setMessage(data.message);
    } catch (error) {
      setError(error.response?.data?.message || "Unable to save your profile.");
    } finally {
      setSaving(false);
    }
  }

  const business = profile?.business;
  const passwordType = showPasswords ? "text" : "password";
  return <div className="page account-profile">
    <header className="account-profile-heading"><h1>My profile</h1><p>Manage your contact details and password.</p></header>
    {error && <p className="commerce-error" role="alert">{error}</p>}
    {message && <p className="account-profile-success" role="status">{message}</p>}
    {loading ? <p role="status">Loading your profile…</p> : !profile ? <button className="commerce-secondary" onClick={loadProfile}>Try again</button> : <div className="account-profile-grid">
      <form className="commerce-panel account-profile-form" onSubmit={saveProfile}>
        <h2>Account details</h2>
        <fieldset disabled={saving}>
          <label htmlFor="profile-email">Email address</label>
          <input id="profile-email" type="email" autoComplete="email" maxLength={255} value={email} onChange={event => setEmail(event.target.value)}/>
          <label htmlFor="profile-phone">Login phone number</label>
          <input id="profile-phone" type="tel" autoComplete="tel" maxLength={15} pattern="\+?[0-9]{7,15}" value={phone} onChange={event => setPhone(event.target.value)} required/>
          <h2>Password</h2>
          <label htmlFor="profile-current-password">Current password</label>
          <input id="profile-current-password" type={passwordType} autoComplete="current-password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} required aria-describedby="profile-password-help"/>
          <small id="profile-password-help">Enter your current password to save account changes.</small>
          <label htmlFor="profile-new-password">New password (optional)</label>
          <input id="profile-new-password" type={passwordType} autoComplete="new-password" minLength={8} value={newPassword} onChange={event => setNewPassword(event.target.value)} aria-describedby="profile-new-password-help"/>
          <small id="profile-new-password-help">Use at least 8 characters, up to 72 UTF-8 bytes.</small>
          <label htmlFor="profile-confirm-password">Confirm new password</label>
          <input id="profile-confirm-password" type={passwordType} autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} required={Boolean(newPassword)}/>
          <label className="account-profile-toggle"><input type="checkbox" checked={showPasswords} onChange={event => setShowPasswords(event.target.checked)}/>Show passwords</label>
          <button className="commerce-primary" type="submit">{saving ? "Saving…" : "Save changes"}</button>
        </fieldset>
      </form>
      <aside className="account-profile-info">
        <section className="commerce-panel"><h2>Account information</h2><dl>
          <div><dt>Role</dt><dd>{profile.user.role.replaceAll("_", " ")}</dd></div>
          <div><dt>Account status</dt><dd>{profile.user.status}</dd></div>
          <div><dt>Member since</dt><dd>{new Date(profile.user.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</dd></div>
        </dl></section>
        {business && <section className="commerce-panel"><h2>Business details</h2><dl>
          <div><dt>Business name</dt><dd>{business.name}</dd></div>
          <div><dt>Business phone</dt><dd>{business.phone}</dd></div>
          <div><dt>Address</dt><dd>{[business.address_line1, business.address_line2, business.city, business.state, business.pincode].filter(Boolean).join(", ")}</dd></div>
          <div><dt>GST number</dt><dd>{business.gst_number || "Not provided"}</dd></div>
          {business.verification_status && <div><dt>Verification</dt><dd>{business.verification_status}</dd></div>}
        </dl></section>}
      </aside>
    </div>}
  </div>;
}
