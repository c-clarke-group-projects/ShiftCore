import { createContext, useContext, useState, type ReactNode } from "react";
import apiClient from "../api/client";
import type { AuthUser } from "../types";

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem("shiftcore_token")
  );
  const [user, setUser] = useState<AuthUser | null>(() => {
    const raw = localStorage.getItem("shiftcore_user");
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  });

  const login = async (email: string, password: string) => {
    const res = await apiClient.post("/auth/login", { email, password });
    const { access_token, user: loggedInUser } = res.data;
    localStorage.setItem("shiftcore_token", access_token);
    localStorage.setItem("shiftcore_user", JSON.stringify(loggedInUser));
    setToken(access_token);
    setUser(loggedInUser);
  };

  const logout = () => {
    localStorage.removeItem("shiftcore_token");
    localStorage.removeItem("shiftcore_user");
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}