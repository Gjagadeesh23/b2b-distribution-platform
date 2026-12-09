import { useState } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { useAuth } from "../context/authState";
import { GoogleLogin } from "@react-oauth/google";

function GoogleIcon() {
return ( <svg viewBox="0 0 48 48" aria-hidden="true"> <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" transform="translate(0 4)"/> <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.73 7.18l7.62 5.91c4.45-4.11 7.15-10.15 7.15-17.56Z"/> <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.2a23.9 23.9 0 0 0 0 21.58l7.98-6.2Z" transform="translate(0 4)"/> <path fill="#34A853" d="M24 47c6.48 0 11.94-2.13 15.92-5.79l-7.62-5.91c-2.12 1.42-4.83 2.27-8.3 2.27-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.2C6.51 41.62 14.62 47 24 47Z" transform="translate(0 -1)"/> </svg>
);
}

function Login() {
const navigate = useNavigate();
const { state } = useLocation();
const shopkeeperDestination = state?.fromGuestCatalog ? "/products" : "/dashboard";
const { login, googleLogin } = useAuth();

const [identifier, setIdentifier] = useState("");
const [password, setPassword] = useState("");
const [showPassword, setShowPassword] = useState(false);
const [loading, setLoading] = useState(false);
const [error, setError] = useState("");

const handleSubmit = async (event) => {
event.preventDefault();
setError("");

if (!identifier.trim() || !password) {
  setError("Please enter your email/phone and password.");
  return;
}

try {
  setLoading(true);

  const response = await login(identifier.trim(), password);
  const loggedInUser = response.user;

  if (loggedInUser?.role === "SHOPKEEPER") {
    navigate(shopkeeperDestination);
  } else if (loggedInUser?.role === "ADMIN") {
    navigate("/admin-dashboard");
  } else if (loggedInUser?.role === "DEALER") {
    navigate("/dealer-dashboard");
  } else if (loggedInUser?.role === "DELIVERY_HELPER") {
    navigate("/delivery-helper-dashboard");
  } else {
    setError("Your account role is not recognized.");
  }
} catch (error) {
  console.error("Login failed:", error);

  setError(
    error.response?.data?.message ||
      "Login failed. Please check your credentials."
  );
} finally {
  setLoading(false);
}

};

const handleGoogleSuccess = async (credentialResponse) => {
  setError("");

  if (!credentialResponse?.credential) {
    setError("Google authentication did not return a valid credential.");
    return;
  }

  try {
    setLoading(true);

    const response = await googleLogin(credentialResponse.credential);
    const loggedInUser = response.user;

    if (loggedInUser?.role === "SHOPKEEPER") {
      navigate(shopkeeperDestination);
    } else if (loggedInUser?.role === "ADMIN") {
    navigate("/admin-dashboard");
  } else if (loggedInUser?.role === "DEALER") {
      navigate("/dealer-dashboard");
    } else if (loggedInUser?.role === "DELIVERY_HELPER") {
      navigate("/delivery-helper-dashboard");
    } else {
      setError("Your account role is not recognized.");
    }
  } catch (error) {
    console.error("Google login failed:", error);

    setError(
      error.response?.data?.message ||
        "Google sign-in failed. Please try again."
    );
  } finally {
    setLoading(false);
  }
};


return ( <main className="auth-page"> <div className="auth-glow auth-glow-one" /> <div className="auth-glow auth-glow-two" />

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
          YOUR BUSINESS, CONNECTED
        </span>

        <h1>
          Simplifying
          <br />
          Distribution.
          <br />
          <span>Empowering Business.</span>
        </h1>

        <p>
          One platform to manage products, track inventory,
          receive orders, and grow your distribution business.
        </p>

        <div className="auth-feature-list">
          <div className="auth-feature">
            <span className="auth-feature-icon">📦</span>
            <div>
              <strong>Product Management</strong>
              <small>Keep your catalog organized</small>
            </div>
          </div>

          <div className="auth-feature">
            <span className="auth-feature-icon">📊</span>
            <div>
              <strong>Inventory Visibility</strong>
              <small>Know your stock at a glance</small>
            </div>
          </div>

          <div className="auth-feature">
            <span className="auth-feature-icon">🚚</span>
            <div>
              <strong>Smarter Distribution</strong>
              <small>Connect orders to deliveries</small>
            </div>
          </div>
        </div>
      </div>

      <div className="auth-brand-footer">
        A smarter way to move business forward.
      </div>

      <div className="auth-decoration auth-decoration-one">📦</div>
      <div className="auth-decoration auth-decoration-two">✓</div>
      <div className="auth-decoration auth-decoration-three">↗</div>
    </aside>

    <section className="auth-form-panel">
      <div className="auth-mobile-logo">
        <div className="auth-brand-logo">B2B</div>
        <strong>SupplyLane</strong>
      </div>

      <div className="auth-form-heading">
        <span className="auth-welcome-label">WELCOME BACK</span>
        <h2>Sign in to your account</h2>
        <p>
          Access your business workspace and continue where
          you left off.
        </p>
      </div>

      {import.meta.env.VITE_GOOGLE_CLIENT_ID && <div className="auth-social-buttons">
        <div className="auth-google-button">
          <GoogleLogin
            onSuccess={handleGoogleSuccess}
            onError={() => {
              setError("Google sign-in failed. Please try again.");
            }}
            text="continue_with"
            theme="outline"
            shape="rectangular"
            size="large"
            width="260"
          />
        </div>


      </div>}

      <div className="auth-divider">
        <span />
        <p>OR CONTINUE WITH EMAIL</p>
        <span />
      </div>

      <form className="auth-form" onSubmit={handleSubmit}>
        <div className="auth-field">
          <label htmlFor="identifier">Email or phone number</label>

          <input
            id="identifier"
            type="text"
            placeholder="you@company.com or phone number"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            autoComplete="username"
            required
          />
        </div>

        <div className="auth-field">
          <div className="auth-password-heading">
            <label htmlFor="password">Password</label>
            <span className="auth-field-hint">Keep it secure</span>
          </div>

          <div className="auth-password-wrapper">
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />

            <button
              type="button"
              className="auth-show-password"
              onClick={() => setShowPassword((current) => !current)}
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
        </div>

        {error && (
          <div className="auth-error" role="alert">
            <span>!</span>
            <p>{error}</p>
          </div>
        )}

        <button
          type="submit"
          className="auth-submit-button"
          disabled={loading}
        >
          {loading ? (
            <>
              <span className="auth-spinner" />
              Signing you in...
            </>
          ) : (
            <>
              Sign In
              <span aria-hidden="true">→</span>
            </>
          )}
        </button>
      </form>
      <div className="auth-register-section">
        <p>Don't have an account yet?</p>

        <Link to="/register" className="auth-register-button">
          Create Account <span>→</span>
        </Link>
        <a href="/guest/" className="auth-register-button">Explore as guest</a>
      </div>

      <div className="auth-security-note">
        <span>🔒</span>
        Your account is protected by secure authentication.
      </div>

      <p className="auth-bottom-note">
        SupplyLane Platform <span>•</span> Business made simpler
      </p>
    </section>
  </section>
</main>

);
}

export default Login;
