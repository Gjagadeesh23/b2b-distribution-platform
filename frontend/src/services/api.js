import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
  headers: {
    "Content-Type": "application/json",
  },
});

// Add JWT token to authenticated requests
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");

    if (token) {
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
    if (error.response?.status === 401 && error.config?.headers?.Authorization && !error.config?.url?.startsWith("/auth/login")) {
      localStorage.removeItem("token");
      window.dispatchEvent(new Event("supplylane:session-expired"));
    }
    return Promise.reject(error);
  }
);

export default api;
