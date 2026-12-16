import { type ReactNode } from "react";
import { NavLink, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard" },
  { to: "/workplace", label: "Workplace Setup" },
  { to: "/staff", label: "Staff Management" },
  { to: "/shifts", label: "Shifts & Coverage" },
  { to: "/leaves", label: "Leave & Unavailability" },
  { to: "/roster", label: "Roster Planner" },
  { to: "/analytics", label: "Fairness & Cost Analytics" },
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
    <div style={{ display: "flex", flexWrap: "wrap", minHeight: "100vh", width: "100%" }}>
      {/* Responsive Left Sidebar (collapses cleanly on 360px mobile viewports) */}
      <aside
        style={{
          flex: "1 1 220px",
          maxWidth: "100%",
          backgroundColor: "#0f172a",
          color: "#f8fafc",
          display: "flex",
          flexDirection: "column",
          padding: "1.25rem 1rem",
        }}
      >
        <div style={{ marginBottom: "1.25rem", paddingLeft: "0.5rem" }}>
          <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "#2dd4bf" }}>
            ShiftCore
          </div>
          <div style={{ fontSize: "0.75rem", color: "#94a3b8", marginTop: "0.2rem" }}>
            CP-SAT Roster Engine
          </div>
        </div>

        <nav style={{ display: "flex", flexDirection: "column", gap: "0.35rem", flex: 1 }}>
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              style={({ isActive }) => ({
                padding: "0.5625rem 0.875rem",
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
            paddingTop: "0.875rem",
            marginTop: "0.875rem",
            fontSize: "0.75rem",
            color: "#94a3b8",
          }}
        >
          <div>Rule Pack: SL-2026-v1</div>
          <div style={{ marginTop: "0.2rem" }}>Shop &amp; Office / Factories</div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div style={{ flex: "999 1 320px", minWidth: 0, display: "flex", flexDirection: "column" }}>
        {/* Top Utility Navbar */}
        <header
          style={{
            minHeight: "64px",
            backgroundColor: "var(--color-bg-surface)",
            borderBottom: "1px solid var(--color-border)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.5rem",
            padding: "0.75rem 1.25rem",
          }}
        >
          <div style={{ fontWeight: 600, fontSize: "1rem" }}>{activeItem.label}</div>

          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.625rem" }}>
            <span
              style={{
                backgroundColor: "#e0e7ff",
                color: "#3730a3",
                fontSize: "0.7rem",
                fontWeight: 600,
                padding: "0.2rem 0.55rem",
                borderRadius: "999px",
                textTransform: "uppercase",
              }}
            >
              {user.role}
            </span>
            <span style={{ fontSize: "0.8125rem", fontWeight: 500 }}>
              {user.full_name}
            </span>
            <button
              onClick={logout}
              style={{
                padding: "0.35rem 0.7rem",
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
        <main style={{ padding: "1.25rem", maxWidth: "1440px", width: "100%", minWidth: 0 }}>
          {children}
        </main>
      </div>
    </div>
  );
}
