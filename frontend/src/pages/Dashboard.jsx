import { Navigate } from "react-router-dom";
import { useAuth } from "../context/authState";

import DealerDashboard from "./DealerDashboard";
import ShopkeeperDashboard from "./ShopkeeperDashboard";

function Dashboard() {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="loading-screen">Loading dashboard...</div>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const role = user.role?.toUpperCase();

  if (role === "DEALER") {
    return <DealerDashboard />;
  }

  if (role === "SHOPKEEPER") {
    return <ShopkeeperDashboard />;
  }

  return (
    <main className="dashboard-content">
      <h2>Account role not configured</h2>
      <p>
        Your account role is {user.role || "unknown"}.
        Please verify the role configuration.
      </p>
    </main>
  );
}

export default Dashboard;