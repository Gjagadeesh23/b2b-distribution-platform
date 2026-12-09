import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useEffect } from "react";
import { useAuth } from "../context/authState";
import Notifications from "./Notifications";

const linksByRole = {
  SHOPKEEPER: [["/products", "Shop"], ["/orders", "My orders"], ["/bills", "Bills & dues"], ["/payments", "Payments & credit"], ["/restock-requests", "Restock requests"], ["/dashboard", "Overview"]],
  DEALER: [["/dealer-dashboard", "Overview"], ["/dealer-products", "Products"], ["/inventory", "Inventory"], ["/dealer-orders", "Orders"], ["/deliveries", "Deliveries"], ["/distributor-restock-requests", "Restock requests"], ["/payment-reminders", "Payment reminders"]],
  DELIVERY_HELPER: [["/delivery-helper-dashboard", "My deliveries"]],
  ADMIN: [["/admin-dashboard", "Dealer approvals"]],
};

const homeByRole = {
  SHOPKEEPER: "/dashboard",
  DEALER: "/dealer-dashboard",
  DELIVERY_HELPER: "/delivery-helper-dashboard",
  ADMIN: "/admin-dashboard",
};

export default function StoreShell({ children }) {
  const { user, logout, guest } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [location.pathname]);
  if (!user || ["/login", "/register"].includes(location.pathname)) return children;
  const links = linksByRole[user.role] || [];
  const home = homeByRole[user.role] || "/";
  const scrollHome = event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // Navigating to the current route does not trigger the pathname effect.
    if (location.pathname === home) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      document.getElementById("store-content")?.focus({ preventScroll: true });
    }
  };
  return <div className="store-app">
    <a className="skip-link" href="#store-content">Skip to content</a>
    <header className="store-header">
      <NavLink className="store-brand" to={home} onClick={scrollHome} aria-label="SupplyLane home"><span className="store-logo">S</span><span>Supply<span>Lane</span><small>YOUR BUSINESS, WELL STOCKED</small></span></NavLink>
      {["SHOPKEEPER", "DEALER"].includes(user.role) && <Notifications key={user.id}/>}
      <div className="store-account"><NavLink className="store-profile-link" to="/profile" aria-label="Open my profile" title="My profile"><span><small>{guest ? "Sample account" : "Welcome back"}</small>{user.name || user.email?.split("@")[0] || user.role.replaceAll("_", " ")}</span></NavLink>{!guest && <button onClick={() => { logout(); navigate("/login"); }}>Sign out</button>}</div>
      {user.role === "SHOPKEEPER" && <NavLink className="store-cart" to="/cart">Cart <span aria-hidden="true">↗</span></NavLink>}
    </header>
    <nav className="store-nav" aria-label="Main navigation">{links.map(([path,label]) => <NavLink key={path} to={path}>{label}</NavLink>)}</nav>
    <main id="store-content" tabIndex={-1}>{children}</main>
    <footer className="store-footer"><strong>SupplyLane</strong><span>Wholesale essentials. One simpler way to shop.</span><NavLink to={home} onClick={scrollHome}>Back to home ↑</NavLink></footer>
  </div>;
}
