import { Fragment, lazy, Suspense, useEffect } from "react";
import PageBoundary from "./components/PageBoundary";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
const Bills = lazy(() => import("./pages/Bills"));
const Profile = lazy(() => import("./pages/Profile"));
const Products = lazy(() => import("./pages/Products"));
const GuestCatalog = lazy(() => import("./pages/GuestCatalog"));
const Checkout = lazy(() => import("./pages/Checkout"));
const Cart = lazy(() => import("./pages/Cart"));
const Orders = lazy(() => import("./pages/Orders"));
import './App.css';
import { useAuth } from "./context/authState";
const DeliveryHelperDashboard = lazy(() => import("./pages/DeliveryHelperDashboard"));
const Login = lazy(() => import("./pages/Login"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const DealerProducts = lazy(() => import("./pages/DealerProducts"));
const Inventory = lazy(() => import("./pages/Inventory"));
const DealerOrders = lazy(() => import("./pages/DealerOrders"));
const DealerDashboard = lazy(() => import("./pages/DealerDashboard"));
const Deliveries = lazy(() => import("./pages/Deliveries"));
const Payments = lazy(() => import("./pages/Payments"));
const PaymentReminders = lazy(() => import("./pages/PaymentReminders"));
const DistributorRestockRequests = lazy(() => import("./pages/DistributorRestockRequests"));
const OrderDetails = lazy(() => import("./pages/OrderDetails"));
const OrderSuccess = lazy(() => import("./pages/OrderSuccess"));
const Register = lazy(() => import("./pages/Register"));
import StoreShell from "./components/StoreShell";
import GuestSession from "./guest/GuestSession";
const RestockRequests = lazy(() => import("./pages/RestockRequests"));
import "./commerce.css";
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
function ProtectedRoute({ children, allowedRoles }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="loading-screen">Loading...</div>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    if (user.role === "ADMIN") return <Navigate to="/admin-dashboard" replace />;
  if (user.role === "DEALER") {
      return <Navigate to="/dealer-dashboard" replace />;
    }

    if (user.role === "DELIVERY_HELPER") {
      return <Navigate to="/delivery-helper-dashboard" replace />;
    }

    if (user.role === "SHOPKEEPER") {
      return <Navigate to="/dashboard" replace />;
    }

    return <Navigate to="/login" replace />;
  }

  return children;
}

function GuestEntry() {
  useEffect(() => { window.location.replace("/guest/"); }, []);
  return <a href="/guest/">Explore as guest</a>;
}

function HomeRedirect() {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="loading-screen">Loading...</div>;
  }

  if (!user) {
    return <GuestEntry />;
  }

  if (user.role === "ADMIN") return <Navigate to="/admin-dashboard" replace />;
  if (user.role === "DEALER") {
    return <Navigate to="/dealer-dashboard" replace />;
  }

  if (user.role === "DELIVERY_HELPER") {
    return <Navigate to="/delivery-helper-dashboard" replace />;
  }
  return <Navigate to="/dashboard" replace />;
}

function CatalogRoute() {
  const { user, loading } = useAuth();

  if (loading) return <div className="loading-screen">Loading...</div>;
  if (!user) return <GuestCatalog />;

  return (
    <ProtectedRoute allowedRoles={["SHOPKEEPER"]}>
      <Products />
    </ProtectedRoute>
  );
}

function App({ guest = false }) {
  const Session = guest ? GuestSession : Fragment;
  return (
    <BrowserRouter basename={guest ? "/guest" : undefined}>
      <Session>
      <StoreShell><PageBoundary><Suspense fallback={<div className="page" role="status"><div className="commerce-panel">Loading your workspace?</div></div>}><Routes>
        <Route path="/restock-requests" element={<ProtectedRoute allowedRoles={["SHOPKEEPER"]}><RestockRequests /></ProtectedRoute>} />
        <Route path="/payment-reminders" element={<ProtectedRoute allowedRoles={["DEALER"]}><PaymentReminders /></ProtectedRoute>} />
        <Route path="/bills" element={<ProtectedRoute allowedRoles={["SHOPKEEPER"]}><Bills /></ProtectedRoute>} />
        <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
        {/* Home redirect */}
        <Route path="/" element={<HomeRedirect />} />

        <Route path="/admin-dashboard" element={<ProtectedRoute allowedRoles={["ADMIN"]}><AdminDashboard /></ProtectedRoute>} />
        {/* Login */}
        <Route path="/login" element={guest ? <Navigate to="/" replace /> : <Login />} />
        
        {/* Registration */}
        <Route
          path="/register"
          element={guest ? <Navigate to="/" replace /> : <Register />}
        />

        {/* Shopkeeper Dashboard */}
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute allowedRoles={["SHOPKEEPER"]}>
              <Dashboard />
            </ProtectedRoute>
          }
        />

        {/* Dealer Dashboard */}
        <Route
          path="/dealer-dashboard"
          element={
            <ProtectedRoute allowedRoles={["DEALER"]}>
              <DealerDashboard />
            </ProtectedRoute>
          }
        />


        <Route path="/products" element={<CatalogRoute />} />

        {/* Dealer Product Management */}
        <Route
          path="/dealer-products"
          element={
            <ProtectedRoute allowedRoles={["DEALER"]}>
              <DealerProducts />
            </ProtectedRoute>
          }
        />

        {/* Shopkeeper Shopping Cart */}
        <Route
          path="/cart"
          element={
            <ProtectedRoute allowedRoles={["SHOPKEEPER"]}>
              <Cart />
            </ProtectedRoute>
          }
        />

        {/* Shopkeeper Orders */}
        <Route
          path="/orders"
          element={
            <ProtectedRoute allowedRoles={["SHOPKEEPER"]}>
              <Orders />
            </ProtectedRoute>
          }
        />

        {/* Shopkeeper Checkout */}
        <Route
          path="/checkout"
          element={
            <ProtectedRoute allowedRoles={["SHOPKEEPER"]}>
              <Checkout />
            </ProtectedRoute>
          }
        />

        {/* Dealer Inventory */}
        <Route
          path="/inventory"
          element={
            <ProtectedRoute allowedRoles={["DEALER"]}>
              <Inventory />
            </ProtectedRoute>
          }
        />

        {/* Dealer Orders */}
        <Route
          path="/dealer-orders"
          element={
            <ProtectedRoute allowedRoles={["DEALER"]}>
              <DealerOrders />
            </ProtectedRoute>
          }
        />

        <Route
          path="/deliveries"
          element={
            <ProtectedRoute allowedRoles={["DEALER"]}>
              <Deliveries />
            </ProtectedRoute>
          }
        />

        {/* Shopkeeper Payments & Credit */}
        <Route
          path="/payments"
          element={
            <ProtectedRoute allowedRoles={["SHOPKEEPER"]}>
              <Payments />
            </ProtectedRoute>
          }
        />

        <Route
          path="/distributor-restock-requests"
          element={
            <ProtectedRoute allowedRoles={["DEALER"]}>
              <DistributorRestockRequests />
            </ProtectedRoute>
          }
        />

        {/* Unknown routes */}
        <Route
          path="*"
          element={<Navigate to="/" replace />}
        />

        {/* Order Details - Accessible by Shopkeepers and Dealers */}
        <Route
          path="/orders/:orderId"
          element={
            <ProtectedRoute allowedRoles={["SHOPKEEPER", "DEALER"]}>
              <OrderDetails />
            </ProtectedRoute>
          }
        />

        <Route
          path="/order-success"
          element={<ProtectedRoute allowedRoles={["SHOPKEEPER"]}><OrderSuccess /></ProtectedRoute>}
        />
              {/* Delivery Helper Dashboard */}
        <Route
          path="/delivery-helper-dashboard"
          element={
            <ProtectedRoute allowedRoles={["DELIVERY_HELPER"]}>
              <DeliveryHelperDashboard />
            </ProtectedRoute>
          }
        />

      </Routes></Suspense></PageBoundary></StoreShell>
      </Session>
    </BrowserRouter>
  );
}

export default App;

