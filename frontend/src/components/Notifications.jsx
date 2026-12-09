import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import api from "../services/api";
import "./Notifications.css";

export default function Notifications() {
  const [notifications, setNotifications] = useState([]);
  const [count, setCount] = useState(0);
  const [error, setError] = useState("");
  const menu = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    const closeOutside = event => {
      if (menu.current?.open && !menu.current.contains(event.target)) {
        menu.current.open = false;
      }
    };
    const closeOnEscape = event => {
      if (event.key === "Escape" && menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);
  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [location]);
  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/notifications");
      setNotifications(data.notifications);
      setCount(data.unread_count);
      setError("");
    } catch { setError("Unable to load notifications."); }
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    window.addEventListener("focus", load);
    window.addEventListener("supplylane:delivery-updated", load);
    window.addEventListener("supplylane:payment-reminder-updated", load);
    return () => { clearInterval(timer); window.removeEventListener("focus", load); window.removeEventListener("supplylane:delivery-updated", load); window.removeEventListener("supplylane:payment-reminder-updated", load); };
  }, [load]);
  async function open(item) {
    if (item.credit_account_id) {
      menu.current.open = false;
      navigate(`/payments?account=${item.credit_account_id}&reminder=${item.id}#payment-reminders`);
      return;
    }
    try { await api.patch(`/notifications/${item.id}/read`); await load(); }
    catch { setError("Unable to mark notification read."); }
    menu.current.open = false;
    navigate(`/orders/${item.order_id}`);
  }
  return <details className="store-notifications" ref={menu}>
    <summary aria-label={`${count} unread notifications`}>Notifications{count > 0 && <span>{count}</span>}</summary>
    <div className="notification-menu"><header><strong>Notifications</strong><button onClick={load}>Refresh</button></header>
      {error && <p role="alert">{error}</p>}
      {!notifications.length && <p>No notifications yet.</p>}
      {notifications.map(item => <button className={item.read_at ? "notification-item" : "notification-item unread"} key={item.id} onClick={() => open(item)}>
        <strong>{item.title}</strong><span>{item.message}</span><small>{new Date(item.created_at).toLocaleString("en-IN")}</small>
      </button>)}
    </div>
  </details>;
}
