import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { readToken, request, storeToken } from "./api.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(() => Boolean(readToken()));

  useEffect(() => {
    if (!readToken()) return;
    request("/me")
      .then((payload) => setUser(payload.data))
      .catch(() => storeToken(null))
      .finally(() => setChecking(false));
  }, []);

  useEffect(() => {
    function onUnauthorized() {
      storeToken(null);
      setUser(null);
    }
    window.addEventListener("apple:unauthorized", onUnauthorized);
    return () => window.removeEventListener("apple:unauthorized", onUnauthorized);
  }, []);

  const signIn = useCallback(async (path, body) => {
    const payload = await request(path, { method: "POST", body });
    storeToken(payload.data.token);
    setUser(payload.data.user);
    return payload.data.user;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await request("/auth/logout", { method: "POST" });
    } finally {
      storeToken(null);
      setUser(null);
    }
  }, []);

  const value = useMemo(() => ({ user, checking, signIn, signOut }), [user, checking, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
