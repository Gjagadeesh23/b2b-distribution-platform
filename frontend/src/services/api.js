import axios from "axios";
import { isGuestPath } from "../guest/guestRoles";
import { readSessionToken, writeSessionToken } from "./sessionToken";

const guest = typeof window !== "undefined" && isGuestPath(window.location.pathname);

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
  ...(guest && {
    adapter: async (config) => {
      const { guestAdapter } = await import("../guest/guestApi");
      return guestAdapter(config);
    },
  }),
  headers: {
    "Content-Type": "application/json",
  },
});

// Add JWT token to authenticated requests
api.interceptors.request.use(
  (config) => {
    if (guest) return config;
    const token = readSessionToken();

    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

api.interceptors.response.use(
  response => response,
  error => {
    const token = guest ? null : readSessionToken();
    if (token && error.response?.status === 401 &&
        error.config?.headers?.Authorization === `Bearer ${token}` &&
        !error.config?.url?.startsWith("/auth/login")) {
      writeSessionToken(null);
      window.dispatchEvent(new Event("supplylane:session-expired"));
    }
    return Promise.reject(error);
  }
);

export default api;
