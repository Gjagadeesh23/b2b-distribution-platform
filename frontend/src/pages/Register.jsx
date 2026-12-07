import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import api from "../services/api";

function Register() {
  const navigate = useNavigate();

  const [accountType, setAccountType] = useState("SHOPKEEPER");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [formData, setFormData] = useState({
    phone: "",
    email: "",
    password: "",
    shop_name: "",
    business_name: "",
    business_phone: "",
    address_line1: "",
    address_line2: "",
    city: "",
    state: "",
    pincode: "",
    gst_number: "",
  });

  const handleChange = (event) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (formData.password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    try {
      setLoading(true);

      const endpoint =
        accountType === "SHOPKEEPER"
          ? "/shopkeepers/register"
          : "/dealers/register";

      const payload =
        accountType === "SHOPKEEPER"
          ? {
              phone: formData.phone.trim(),
              email: formData.email.trim() || null,
              password: formData.password,
              shop_name: formData.shop_name.trim(),
              address_line1: formData.address_line1.trim(),
              address_line2: formData.address_line2.trim(),
              city: formData.city.trim(),
              state: formData.state.trim(),
              pincode: formData.pincode.trim(),
              gst_number: formData.gst_number.trim(),
            }
          : {
              phone: formData.phone.trim(),
              email: formData.email.trim() || null,
              password: formData.password,
              business_name: formData.business_name.trim(),
              business_phone: formData.business_phone.trim(),
              address_line1: formData.address_line1.trim(),
              address_line2: formData.address_line2.trim(),
              city: formData.city.trim(),
              state: formData.state.trim(),
              pincode: formData.pincode.trim(),
              gst_number: formData.gst_number.trim(),
            };

      const response = await api.post(endpoint, payload);

      setSuccess(
        accountType === "DEALER"
          ? "Registration successful! Your dealer account is awaiting verification."
          : "Your shopkeeper account has been created successfully!"
      );

      console.log("REGISTRATION RESPONSE:", response.data);

    } catch (err) {
      console.error("Registration error:", err);

      setError(
        err.response?.data?.message ||
          "Registration failed. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-glow auth-glow-one" />
      <div className="auth-glow auth-glow-two" />

      <section className="auth-shell">

        <aside className="auth-brand-panel">
          <div className="auth-brand">
            <div className="auth-brand-logo">B2B</div>

            <div>
              <strong>SupplyLane</strong>
              <span>Business Network</span>
            </div>
          </div>

          <div className="auth-brand-content">
            <span className="auth-eyebrow">
              JOIN OUR BUSINESS NETWORK
            </span>

            <h1>
              Grow Your
              <br />
              Business.
              <br />
              <span>Connect Smarter.</span>
            </h1>

            <p>
              Join a connected distribution ecosystem
              that simplifies ordering, inventory,
              payments and business operations.
            </p>
          </div>

          <div className="auth-brand-footer">
            Your business journey starts here.
          </div>
        </aside>

        <section className="auth-form-panel">

          <div className="auth-form-heading">
            <span className="auth-welcome-label">
              CREATE ACCOUNT
            </span>

            <h2>Join SupplyLane</h2>

            <p>
              Select your account type and enter your details.
            </p>
          </div>

          <div className="auth-social-buttons">
            <button
              type="button"
              className="auth-social-button"
              onClick={() => setAccountType("SHOPKEEPER")}
              style={{
                borderColor:
                  accountType === "SHOPKEEPER"
                    ? "#6545e8"
                    : undefined,
                background:
                  accountType === "SHOPKEEPER"
                    ? "#f3efff"
                    : undefined,
              }}
            >
              🏪 Shopkeeper
            </button>

            <button
              type="button"
              className="auth-social-button"
              onClick={() => setAccountType("DEALER")}
              style={{
                borderColor:
                  accountType === "DEALER"
                    ? "#6545e8"
                    : undefined,
                background:
                  accountType === "DEALER"
                    ? "#f3efff"
                    : undefined,
              }}
            >
              🏢 Distributor / Dealer
            </button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>

            <div className="auth-field">
              <label>
                {accountType === "SHOPKEEPER"
                  ? "Shop Name"
                  : "Business Name"}
              </label>

              <input
                name={
                  accountType === "SHOPKEEPER"
                    ? "shop_name"
                    : "business_name"
                }
                value={
                  accountType === "SHOPKEEPER"
                    ? formData.shop_name
                    : formData.business_name
                }
                onChange={handleChange}
                placeholder="Enter business name"
                required
              />
            </div>

            <div className="auth-field">
              <label>Owner's Phone Number</label>

              <input
                name="phone"
                type="tel"
                value={formData.phone}
                onChange={handleChange}
                placeholder="Enter phone number"
                required
              />
            </div>

            {accountType === "DEALER" && (
              <div className="auth-field">
                <label>Business Phone Number</label>

                <input
                  name="business_phone"
                  type="tel"
                  value={formData.business_phone}
                  onChange={handleChange}
                  placeholder="Enter business phone"
                  required
                />
              </div>
            )}

            <div className="auth-field">
              <label>Email Address</label>

              <input
                name="email"
                type="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="you@company.com"
              />
            </div>

            <div className="auth-field">
              <label>Password</label>

              <input
                name="password"
                type="password"
                value={formData.password}
                onChange={handleChange}
                placeholder="Minimum 8 characters"
                required
                minLength={8}
              />
            </div>

            <div className="auth-field">
              <label>Address Line 1</label>

              <input
                name="address_line1"
                value={formData.address_line1}
                onChange={handleChange}
                placeholder="Enter address"
                required
              />
            </div>

            <div className="auth-field">
              <label>Address Line 2</label>

              <input
                name="address_line2"
                value={formData.address_line2}
                onChange={handleChange}
                placeholder="Landmark (optional)"
              />
            </div>

            <div className="auth-field">
              <label>City</label>

              <input
                name="city"
                value={formData.city}
                onChange={handleChange}
                placeholder="Enter city"
                required
              />
            </div>

            <div className="auth-field">
              <label>State</label>

              <input
                name="state"
                value={formData.state}
                onChange={handleChange}
                placeholder="Enter state"
                required
              />
            </div>

            <div className="auth-field">
              <label>PIN Code</label>

              <input
                name="pincode"
                value={formData.pincode}
                onChange={handleChange}
                placeholder="Enter PIN code"
                required
              />
            </div>

            <div className="auth-field">
              <label>GST Number (Optional)</label>

              <input
                name="gst_number"
                value={formData.gst_number}
                onChange={handleChange}
                placeholder="Enter GST number"
              />
            </div>

            {error && (
              <div className="auth-error" role="alert">
                <span>!</span>
                <p>{error}</p>
              </div>
            )}

            {success && (
              <div className="auth-success" role="status">
                {success}
                <button
                  type="button"
                  onClick={() => navigate("/login")}
                >
                  Continue to Login →
                </button>
              </div>
            )}

            <button
              type="submit"
              className="auth-submit-button"
              disabled={loading || Boolean(success)}
            >
              {loading
                ? "Creating Account..."
                : "Create Account →"}
            </button>

          </form>

          <p className="auth-bottom-note">
            Already have an account?{" "}
            <Link to="/login">Sign In</Link>
          </p>

        </section>
      </section>
    </main>
  );
}

export default Register;