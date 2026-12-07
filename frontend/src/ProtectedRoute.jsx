import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./context/authState";

function ProtectedRoute() {
  const { user, token, loading } = useAuth();
  const location = useLocation();

  // Wait until the authentication check finishes.
  if (loading) {
    return (
      <div className="auth-loading">
        <p>Checking authentication...</p>
      </div>
    );
  }

  // Redirect unauthenticated users to login.
  if (!token || !user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location }}
      />
    );
  }

  // Render the requested page if authenticated.
  return <Outlet />;
}

export default ProtectedRoute;