import { Link } from "react-router-dom";
import { useAuth } from "../context/authState";
const tools = [
  ["Bills & dues", "See how much you owe each distributor and review unpaid bills.", "/bills", "?", "View bills"],
  ["Shop products", "Compare distributor prices and availability, then add essentials to your cart.", "/products", "▦", "Browse products"],
  ["Shopping cart", "Review quantities, taxes and your total before placing an order.", "/cart", "▣", "Open cart"],
  ["Your orders", "Track every purchase, check delivery progress and download invoices.", "/orders", "↗", "View orders"],
  ["Payments & credit", "See outstanding balances, payment records and distributor credit accounts.", "/payments", "₹", "View payments"],
  ["Restock requests", "Ask distributors to replenish products and follow the status of your requests.", "/restock-requests", "↻", "Manage requests"],
  ["Delivery tracking", "Follow your orders from confirmation through to delivery at your shop.", "/orders?status=OUT_FOR_DELIVERY", "→", "Track deliveries"],
];
export default function ShopkeeperDashboard() {
  const { user } = useAuth();
  return <div className="page shop-overview"><header className="shop-overview-hero"><div><p className="commerce-kicker">YOUR BUSINESS, WELL STOCKED</p><h1>Everything your shop needs.</h1><p>Welcome back, {user?.name || user?.email?.split("@")[0] || "shopkeeper"}. Your next restock starts here.</p></div><Link className="commerce-primary" to="/products">Start shopping →</Link></header><div className="commerce-heading"><div><h2>Your business workspace</h2><p>Shopping, payments and deliveries, together in one place.</p></div></div><section className="shop-tools-grid" aria-label="Shop tools">{tools.map(([title,description,path,icon,label]) => <article className="shop-tool-card" key={title}><span className="shop-tool-icon" aria-hidden="true">{icon}</span><h2>{title}</h2><p>{description}</p><Link className="commerce-secondary" to={path}>{label} →</Link></article>)}</section></div>;
}
