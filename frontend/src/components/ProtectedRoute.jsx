import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/authState";

function ProtectedRoute({ allowedRoles }) {
  const { user, token, loading } = useAuth();

  // Wait until the authentication check finishes.
  if (loading) {
    return (
      <div style={{ padding: "40px", textAlign: "center" }}>
        Checking authentication...
      </div>
    );
  }

  // Redirect unauthenticated users to login.
  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }

  // Prevent users from accessing another role's pages.
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const dashboardByRole = {
      ADMIN: "/admin-dashboard",
      SHOPKEEPER: "/dashboard",
      DEALER: "/dealer-dashboard",
      DELIVERY_HELPER: "/delivery-helper-dashboard",
    };

    const correctDashboard = dashboardByRole[user.role];

    if (correctDashboard) {
      return <Navigate to={correctDashboard} replace />;
    }

    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}

export default ProtectedRoute;