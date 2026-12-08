import { type ReactNode } from "react";
import { NavLink, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard" },
  { to: "/workplace", label: "Workplace Setup" },
  { to: "/staff", label: "Staff Management" },
  { to: "/shifts", label: "Shifts & Coverage" },
  { to: "/roster", label: "Roster Planner" },
];

export default function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const location = useLocation();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const activeItem =
    NAV_ITEMS.find((item) => item.to === location.pathname) || NAV_ITEMS[0];

  return (
    <div style={{ display: "flex", minHeight: "100vh" }}>
      {/* Fixed Left Sidebar (240px) */}
      <aside
        style={{
          width: "240px",
          backgroundColor: "#0f172a",
          color: "#f8fafc",
          display: "flex",
          flexDirection: "column",
          padding: "1.5rem 1rem",
          flexShrink: 0,
        }}
      >
        <div style={{ marginBottom: "2rem", paddingLeft: "0.5rem" }}>
          <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "#2dd4bf" }}>
            ShiftCore
          </div>
          <div style={{ fontSize: "0.75rem", color: "#94a3b8", marginTop: "0.25rem" }}>
            CP-SAT Roster Engine
          </div>
        </div>

        <nav style={{ display: "flex", flexDirection: "column", gap: "0.375rem", flex: 1 }}>
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              style={({ isActive }) => ({
                padding: "0.625rem 0.875rem",
                borderRadius: "0.5rem",
                textDecoration: "none",
                fontSize: "0.875rem",
                fontWeight: 500,
                color: isActive ? "#ffffff" : "#cbd5e1",
                backgroundColor: isActive ? "var(--color-primary)" : "transparent",
              })}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div
          style={{
            borderTop: "1px solid #1e293b",
            paddingTop: "1rem",
            fontSize: "0.75rem",
            color: "#94a3b8",
          }}
        >
          <div>Rule Pack: SL-2026-v1</div>
          <div style={{ marginTop: "0.25rem" }}>Shop &amp; Office / Factories</div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        {/* Top Utility Navbar (64px) */}
        <header
          style={{
            height: "64px",
            backgroundColor: "var(--color-bg-surface)",
            borderBottom: "1px solid var(--color-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 1.5rem",
          }}
        >
          <div style={{ fontWeight: 600, fontSize: "1rem" }}>{activeItem.label}</div>

          <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
            <span
              style={{
                backgroundColor: "#e0e7ff",
                color: "#3730a3",
                fontSize: "0.75rem",
                fontWeight: 600,
                padding: "0.25rem 0.625rem",
                borderRadius: "999px",
                textTransform: "uppercase",
              }}
            >
              {user.role}
            </span>
            <span style={{ fontSize: "0.875rem", fontWeight: 500 }}>
              {user.full_name}
            </span>
            <button
              onClick={logout}
              style={{
                padding: "0.375rem 0.75rem",
                fontSize: "0.8125rem",
                borderRadius: "0.375rem",
                border: "1px solid var(--color-border)",
                backgroundColor: "#ffffff",
                cursor: "pointer",
              }}
            >
              Logout
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main style={{ padding: "1.5rem", maxWidth: "1440px", width: "100%" }}>
          {children}
        </main>
      </div>
    </div>
  );
}