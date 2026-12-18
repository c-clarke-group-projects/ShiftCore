import { useState, type ReactNode } from "react";
import { NavLink, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
}

const iconProps = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const NAV_ITEMS: NavItem[] = [
  {
    to: "/",
    label: "Dashboard",
    icon: (
      <svg {...iconProps}>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
      </svg>
    ),
  },
  {
    to: "/workplace",
    label: "Workplace Setup",
    icon: (
      <svg {...iconProps}>
        <path d="M3 21h18" />
        <path d="M5 21V7l7-4 7 4v14" />
        <path d="M9 10h6M9 14h6" />
      </svg>
    ),
  },
  {
    to: "/staff",
    label: "Staff Management",
    icon: (
      <svg {...iconProps}>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
  {
    to: "/shifts",
    label: "Shifts & Coverage",
    icon: (
      <svg {...iconProps}>
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
    ),
  },
  {
    to: "/leaves",
    label: "Leave & Unavailability",
    icon: (
      <svg {...iconProps}>
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
    ),
  },
  {
    to: "/roster",
    label: "Roster Planner",
    icon: (
      <svg {...iconProps}>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M3 9h18M9 21V9" />
      </svg>
    ),
  },
  {
    to: "/analytics",
    label: "Fairness & Cost Analytics",
    icon: (
      <svg {...iconProps}>
        <line x1="18" y1="20" x2="18" y2="10" />
        <line x1="12" y1="20" x2="12" y2="4" />
        <line x1="6" y1="20" x2="6" y2="14" />
      </svg>
    ),
  },
];

export default function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const activeItem =
    NAV_ITEMS.find((item) => item.to === location.pathname) || NAV_ITEMS[0];

  const renderSidebarContent = () => (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1.75rem", padding: "0 0.5rem" }}>
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: "0.65rem",
            background: "linear-gradient(135deg, #2563eb 0%, #14b8a6 100%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#ffffff",
            fontWeight: 800,
            fontSize: "1.1rem",
            boxShadow: "0 6px 14px rgba(20, 184, 166, 0.35)",
          }}
        >
          S
        </div>
        <div>
          <div style={{ fontSize: "1.15rem", fontWeight: 700, color: "#ffffff", letterSpacing: "-0.02em" }}>
            ShiftCore
          </div>
          <div style={{ fontSize: "0.72rem", color: "#5eead4", fontWeight: 500 }}>
            Ocean CP-SAT Engine
          </div>
        </div>
      </div>

      <nav style={{ display: "flex", flexDirection: "column", gap: "0.3rem", flex: 1 }}>
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            onClick={() => setMobileOpen(false)}
            style={({ isActive }) => ({
              display: "flex",
              alignItems: "center",
              gap: "0.7rem",
              padding: "0.65rem 0.85rem",
              borderRadius: "0.6rem",
              textDecoration: "none",
              fontSize: "0.875rem",
              fontWeight: isActive ? 600 : 500,
              color: isActive ? "var(--sidebar-text-active)" : "var(--sidebar-text)",
              background: isActive ? "var(--sidebar-active-bg)" : "transparent",
              boxShadow: isActive ? "0 4px 12px rgba(29, 91, 214, 0.35)" : "none",
              transition: "all 160ms ease",
            })}
          >
            <span style={{ display: "flex", opacity: 0.92 }}>{item.icon}</span>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div
        style={{
          marginTop: "1.5rem",
          padding: "0.85rem",
          borderRadius: "0.75rem",
          backgroundColor: "rgba(255, 255, 255, 0.06)",
          border: "1px solid rgba(255, 255, 255, 0.08)",
          fontSize: "0.74rem",
          color: "#94a3b8",
        }}
      >
        <div style={{ color: "#5eead4", fontWeight: 700, marginBottom: "0.2rem" }}>
          SL-2026-v1 Rule Pack
        </div>
        <div>Shop &amp; Office / Factories</div>
      </div>
    </>
  );

  return (
    <div style={{ display: "flex", minHeight: "100vh", width: "100%", backgroundColor: "var(--color-bg-app)" }}>
      {/* Desktop Sidebar */}
      <aside
        className="ocean-desktop-sidebar"
        style={{
          width: "256px",
          flexShrink: 0,
          background: "var(--sidebar-bg)",
          color: "#f8fafc",
          display: "flex",
          flexDirection: "column",
          padding: "1.25rem 1rem",
          position: "sticky",
          top: 0,
          height: "100vh",
          overflowY: "auto",
        }}
      >
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(7, 23, 43, 0.6)",
            backdropFilter: "blur(3px)",
            zIndex: 90,
            display: "flex",
          }}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "260px",
              height: "100%",
              background: "var(--sidebar-bg)",
              padding: "1.25rem 1rem",
              display: "flex",
              flexDirection: "column",
              boxShadow: "0 20px 40px rgba(0,0,0,0.45)",
            }}
          >
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <header
          style={{
            minHeight: "64px",
            backgroundColor: "var(--color-bg-surface)",
            borderBottom: "1px solid var(--color-border)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            padding: "0.75rem 1.5rem",
            position: "sticky",
            top: 0,
            zIndex: 40,
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <button
              type="button"
              className="ocean-mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              style={{
                padding: "0.45rem",
                borderRadius: "0.5rem",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--color-bg-subtle)",
                color: "var(--color-text-main)",
                cursor: "pointer",
                display: "none",
              }}
            >
              <svg {...iconProps}>
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <div>
              <div style={{ fontWeight: 700, fontSize: "1.05rem", letterSpacing: "-0.01em" }}>
                {activeItem.label}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", flexWrap: "wrap" }}>
            {/* Theme Toggle Switch */}
            <button
              type="button"
              onClick={toggleTheme}
              title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.4rem",
                padding: "0.4rem 0.75rem",
                borderRadius: "999px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--color-bg-subtle)",
                color: "var(--color-text-main)",
                fontSize: "0.78rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <span>{theme === "light" ? "🌙 Dark" : "☀️ Light"}</span>
            </button>

            <span
              style={{
                backgroundColor: "var(--color-primary-soft)",
                color: "var(--color-primary)",
                fontSize: "0.7rem",
                fontWeight: 700,
                padding: "0.25rem 0.6rem",
                borderRadius: "999px",
                textTransform: "uppercase",
                letterSpacing: "0.03em",
              }}
            >
              {user.role}
            </span>

            <span style={{ fontSize: "0.84rem", fontWeight: 600 }}>
              {user.full_name}
            </span>

            <button
              type="button"
              onClick={logout}
              style={{
                padding: "0.4rem 0.8rem",
                fontSize: "0.8125rem",
                fontWeight: 600,
                borderRadius: "0.5rem",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--color-bg-surface)",
                color: "var(--color-text-main)",
                cursor: "pointer",
              }}
            >
              Logout
            </button>
          </div>
        </header>

        <main
          className="ocean-fade-in"
          style={{
            padding: "1.5rem",
            maxWidth: "1440px",
            width: "100%",
            margin: "0 auto",
            minWidth: 0,
          }}
        >
          {children}
        </main>
      </div>

      {/* Responsive CSS rule for mobile sidebar toggle */}
      <style>{`
        @media (max-width: 900px) {
          .ocean-desktop-sidebar { display: none !important; }
          .ocean-mobile-menu-btn { display: inline-flex !important; }
        }
      `}</style>
    </div>
  );
}
