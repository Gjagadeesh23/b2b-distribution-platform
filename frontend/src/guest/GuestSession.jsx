import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../context/authState";
import { getGuestUser, guestRoleKey, guestRoles, readGuestRole } from "./guestRoles";
import "./GuestSession.css";

export default function GuestSession({ children }) {
  const [role, setRole] = useState(readGuestRole);
  const navigate = useNavigate();

  useEffect(() => { sessionStorage.setItem(guestRoleKey, role); }, [role]);

  function switchRole(event) {
    const next = event.target.value;
    sessionStorage.setItem(guestRoleKey, next);
    setRole(next);
    navigate(guestRoles[next].home, { replace: true });
  }

  return (
    <>
      <aside className="guest-session" aria-label="Guest workspace controls">
        <div>
          <strong>Guest workspace</strong>
          <p>Try the cart and checkout with sample data. Other screens are view-only. Sample orders reset on refresh.</p>
        </div>
        <label>
          View as
          <select value={role} onChange={switchRole}>
            {Object.entries(guestRoles).map(([value, { label }]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <a className="commerce-secondary" href="/login">Sign in</a>
      </aside>
      <AuthContext.Provider key={role} value={{ user: getGuestUser(role), loading: false, guest: true }}>
        {children}
      </AuthContext.Provider>
    </>
  );
}
