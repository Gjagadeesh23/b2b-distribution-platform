import { useEffect, useState } from "react";
import api from "../services/api";
import { readSessionToken, restoreSessionToken, writeSessionToken } from "../services/sessionToken";
import { AuthContext } from "./authState";

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    function clearSession() {
      setToken(null);
      setUser(null);
      setLoading(false);
    }

    const token = restoreSessionToken();
    const controller = new AbortController();
    window.addEventListener("supplylane:session-expired", clearSession);

    if (token) {
      api.get("/auth/me", {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      }).then(({ data }) => {
        if (controller.signal.aborted || readSessionToken() !== token) return;
        setToken(token);
        setUser(data.user);
        setLoading(false);
      }).catch(() => {
        if (controller.signal.aborted || readSessionToken() !== token) return;
        writeSessionToken(null);
        clearSession();
      });
    } else {
      clearSession();
    }

    return () => {
      controller.abort();
      window.removeEventListener("supplylane:session-expired", clearSession);
    };
  }, []);

  async function signIn(path, credentials) {
    const { data } = await api.post(path, credentials);
    const receivedToken = data.token;
    const profile = await api.get("/auth/me", {
      headers: { Authorization: `Bearer ${receivedToken}` },
    });

    writeSessionToken(receivedToken);
    setToken(receivedToken);
    setUser(profile.data.user);
    setLoading(false);
    return { ...data, user: profile.data.user };
  }

  const login = (identifier, password) => signIn("/auth/login", { identifier, password });
  const googleLogin = credential => signIn("/auth/login/google", { credential });

  function logout() {
    writeSessionToken(null);
    setToken(null);
    setUser(null);
    setLoading(false);
  }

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
