import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { GoogleOAuthProvider } from "@react-oauth/google";

import "./index.css";
import App from "./App.jsx";
import "./theme.css";
import { AuthProvider } from "./context/AuthContext";
import { isGuestPath } from "./guest/guestRoles";

const guest = isGuestPath(window.location.pathname);

createRoot(document.getElementById("root")).render(
  <StrictMode>
    {guest ? <App guest /> : <GoogleOAuthProvider
      clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID}
    >
      <AuthProvider>
        <App />
      </AuthProvider>
    </GoogleOAuthProvider>}
  </StrictMode>
);
