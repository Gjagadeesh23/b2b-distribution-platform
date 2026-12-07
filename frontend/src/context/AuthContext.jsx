import { useEffect, useState } from "react";
import api from "../services/api";

import { AuthContext } from "./authState";

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(
    localStorage.getItem("token")
  );
  const [loading, setLoading] = useState(true);

  // GET CURRENT USER
  const fetchCurrentUser = async () => {
    try {
      const response = await api.get("/auth/me");

  
      setUser(response.data.user);
    } catch (error) {
      console.error(
        "Authentication check failed:",
        error.response?.data || error.message
      );

      localStorage.removeItem("token");
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  // LOGIN
  const login = async (identifier, password) => {
    const response = await api.post("/auth/login", {
      identifier,
      password,
    });


    const receivedToken = response.data.token;

    localStorage.setItem("token", receivedToken);
    setToken(receivedToken);

    // Fetch complete authenticated user profile
    const userResponse = await api.get("/auth/me");

    const loggedInUser = userResponse.data.user;


    setUser(loggedInUser);
    setLoading(false);

    return {
      ...response.data,
      user: loggedInUser,
    };
  };

  // GOOGLE LOGIN
  const googleLogin = async (credential) => {
    const response = await api.post("/auth/login/google", {
      credential,
    });


    const receivedToken = response.data.token;

    // Save application JWT
    localStorage.setItem("token", receivedToken);
    setToken(receivedToken);

    // Fetch complete authenticated profile
    const userResponse = await api.get("/auth/me");

    const loggedInUser = userResponse.data.user;


    setUser(loggedInUser);
    setLoading(false);

    return {
      ...response.data,
      user: loggedInUser,
    };
  };

  // LOGOUT
  const logout = () => {
    localStorage.removeItem("token");

    setToken(null);
    setUser(null);
    setLoading(false);
  };

  // CHECK EXISTING LOGIN
  useEffect(() => {
    const onSessionExpired = () => { setToken(null); setUser(null); setLoading(false); };
    window.addEventListener("supplylane:session-expired", onSessionExpired);
    return () => window.removeEventListener("supplylane:session-expired", onSessionExpired);
  }, []);

  useEffect(() => {
    if (localStorage.getItem("token")) {
      fetchCurrentUser();
    } else {
      setLoading(false);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        googleLogin,
        logout,
        updateUser: changes => setUser(previous => ({ ...previous, ...changes })),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

