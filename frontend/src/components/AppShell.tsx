import { useEffect, useMemo, useState, type ReactNode } from "react";
import { NavLink, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import ShiftLogo from "./ShiftLogo";

const API_HEALTH_URL = "http://localhost:8000/health";
const COLLAPSE_KEY = "shiftcore_sidebar_collapsed";

interface NavItem {
  to: string;
  label: string;
  group: "Plan" | "Operate" | "Insights";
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
    group: "Plan",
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
    group: "Plan",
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
    group: "Plan",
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
    group: "Plan",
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
    group: "Plan",
    icon: (
      <svg {...iconProps}>
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
    ),
  },
 feature/SC-304-employee-self-service
    {
    to: "/my-schedule",
    label: "My Schedule",
    group: "Operate",
    icon: (
      <svg {...iconProps}>
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
        <path d="m9 16 2 2 4-4" />
      </svg>
    ),
  },
 develop
  {
    to: "/roster",
    label: "Roster Planner",
    group: "Operate",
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
    group: "Insights",
    icon: (
      <svg {...iconProps}>
        <line x1="18" y1="20" x2="18" y2="10" />
        <line x1="12" y1="20" x2="12" y2="4" />
        <line x1="6" y1="20" x2="6" y2="14" />
      </svg>
    ),
  },
];

const GROUPS: Array<NavItem["group"]> = ["Plan", "Operate", "Insights"];

export default function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(
    () => localStorage.getItem(COLLAPSE_KEY) === "1"
  );
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [apiStatus, setApiStatus] = useState<{ online: boolean; ms: number | null }>({
    online: true,
    ms: null,
  });

  // Persist sidebar collapse preference
  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
  }, [collapsed]);

  // Live API latency ping (every 30s)
  useEffect(() => {
    let active = true;
    const ping = async () => {
      const start = performance.now();
      try {
        const res = await fetch(API_HEALTH_URL);
        const ms = Math.round(performance.now() - start);
        if (active) setApiStatus({ online: res.ok, ms: res.ok ? ms : null });
      } catch {
        if (active) setApiStatus({ online: false, ms: null });
      }
    };
    void ping();
    const id = window.setInterval(() => void ping(), 30000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, []);

  // Ctrl+K / Cmd+K command palette shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return NAV_ITEMS;
    return NAV_ITEMS.filter(
      (i) => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q)
    );
  }, [search]);

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const activeItem =
    NAV_ITEMS.find((item) => item.to === location.pathname) || NAV_ITEMS[0];

  const renderSidebarContent = (isMobile = false) => {
    const isRail = collapsed && !isMobile;

    return (
      <>
        {/* Logo + Collapse Toggle */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: isRail ? "center" : "space-between",
            marginBottom: "1.5rem",
            padding: "0 0.25rem",
            minHeight: "40px",
          }}
        >
          <ShiftLogo
            variant={isRail ? "icon" : "horizontal"}
            colorMode="white"
            size={34}
          />
          {!isMobile && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={isRail ? "Expand sidebar" : "Collapse sidebar"}
              title={isRail ? "Expand sidebar" : "Collapse sidebar"}
              style={{
                width: 28,
                height: 28,
                borderRadius: "6px",
                border: "1px solid rgba(255,255,255,0.14)",
                backgroundColor: "rgba(255,255,255,0.06)",
                color: "#cbd5e1",
                cursor: "pointer",
                display: isRail ? "none" : "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "12px",
              }}
            >
              ‹
            </button>
          )}
        </div>

        {/* Grouped Navigation */}
        <nav style={{ display: "flex", flexDirection: "column", gap: "1.1rem", flex: 1 }}>
          {GROUPS.map((group) => {
            const items = NAV_ITEMS.filter((i) => i.group === group);
            return (
              <div key={group} style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                {!isRail && (
                  <div
                    style={{
                      fontSize: "10px",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      letterSpacing: "0.08em",
                      color: "#64748b",
                      padding: "0 0.75rem 0.2rem",
                    }}
                  >
                    {group}
                  </div>
                )}
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/"}
                    title={isRail ? item.label : undefined}
                    onClick={() => setMobileOpen(false)}
                    style={({ isActive }) => ({
                      display: "flex",
                      alignItems: "center",
                      justifyContent: isRail ? "center" : "flex-start",
                      gap: "0.7rem",
                      padding: isRail ? "0.65rem" : "0.6rem 0.85rem",
                      borderRadius: "0.6rem",
                      textDecoration: "none",
                      fontSize: "0.875rem",
                      fontWeight: isActive ? 600 : 500,
                      color: isActive ? "var(--sidebar-text-active)" : "var(--sidebar-text)",
                      background: isActive ? "var(--sidebar-active-bg)" : "transparent",
                      borderLeft: !isRail && isActive ? "3px solid #5eead4" : "3px solid transparent",
                      boxShadow: isActive ? "0 4px 12px rgba(29, 91, 214, 0.3)" : "none",
                      transition: "all 150ms ease",
                    })}
                  >
                    <span style={{ display: "flex", opacity: 0.92 }}>{item.icon}</span>
                    {!isRail && <span>{item.label}</span>}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>

        {/* Expand button when in rail mode */}
        {isRail && (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            style={{
              marginTop: "0.75rem",
              padding: "0.5rem",
              borderRadius: "8px",
              border: "1px solid rgba(255,255,255,0.14)",
              backgroundColor: "rgba(255,255,255,0.06)",
              color: "#cbd5e1",
              cursor: "pointer",
            }}
          >
            ›
          </button>
        )}

        {/* Rule Pack Footer Card */}
        {!isRail && (
          <div
            style={{
              marginTop: "1rem",
              padding: "0.85rem",
              borderRadius: "0.75rem",
              backgroundColor: "rgba(255, 255, 255, 0.06)",
              border: "1px solid rgba(255, 255, 255, 0.09)",
              fontSize: "0.74rem",
              color: "#94a3b8",
            }}
          >
            <div style={{ color: "#5eead4", fontWeight: 700, marginBottom: "0.2rem" }}>
              SL-2026-v1 Rule Pack
            </div>
            <div>Shop &amp; Office / Factories</div>
          </div>
        )}
      </>
    );
  };

  return (
    <div style={{ display: "flex", minHeight: "100vh", width: "100%", backgroundColor: "var(--color-bg-app)" }}>
      {/* Desktop Sidebar */}
      <aside
        className="ocean-desktop-sidebar"
        style={{
          width: collapsed ? "78px" : "256px",
          flexShrink: 0,
          background: "var(--sidebar-bg)",
          color: "#f8fafc",
          display: "flex",
          flexDirection: "column",
          padding: "1.1rem 0.75rem",
          position: "sticky",
          top: 0,
          height: "100vh",
          overflowY: "auto",
          transition: "width 220ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {renderSidebarContent(false)}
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
            {renderSidebarContent(true)}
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
            padding: "0.65rem 1.5rem",
            position: "sticky",
            top: 0,
            zIndex: 40,
            boxShadow: "var(--shadow-sm)",
          }}
        >
          {/* Left: Hamburger + Breadcrumb / Title */}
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
              <div style={{ fontSize: "11px", color: "var(--color-text-muted)", fontWeight: 500 }}>
                ShiftCore / {activeItem.group}
              </div>
              <div style={{ fontWeight: 700, fontSize: "1.02rem", letterSpacing: "-0.01em" }}>
                {activeItem.label}
              </div>
            </div>
          </div>

          {/* Right: Command Palette, API Latency, Compliance Shield, Theme, User */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.5rem",
                padding: "0.38rem 0.7rem",
                borderRadius: "0.5rem",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--color-bg-subtle)",
                color: "var(--color-text-muted)",
                fontSize: "0.78rem",
                cursor: "pointer",
              }}
            >
              <span>Search…</span>
              <kbd
                style={{
                  fontSize: "10px",
                  padding: "1px 5px",
                  borderRadius: "4px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--color-bg-surface)",
                }}
              >
                Ctrl+K
              </kbd>
            </button>

            <span
              className="ocean-badge"
              style={{
                backgroundColor: apiStatus.online ? "var(--color-success-bg)" : "var(--color-danger-bg)",
                color: apiStatus.online ? "var(--color-success-text)" : "var(--color-danger-text)",
                borderColor: apiStatus.online ? "var(--color-success-border)" : "var(--color-danger-border)",
              }}
              title="Backend API status"
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: "50%",
                  backgroundColor: apiStatus.online ? "#16a34a" : "#dc2626",
                }}
              />
              {apiStatus.online ? `API ${apiStatus.ms ?? ""}ms` : "API offline"}
            </span>

            <span
              className="ocean-badge"
              style={{
                backgroundColor: "var(--color-accent-soft)",
                color: "var(--ocean-teal, #0d9488)",
                borderColor: "var(--color-border)",
              }}
              title="Active statutory rule pack"
            >
              SL-2026-v1
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                padding: "0.38rem 0.7rem",
                borderRadius: "999px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--color-bg-subtle)",
                color: "var(--color-text-main)",
                fontSize: "0.78rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {theme === "light" ? "Dark" : "Light"}
            </button>

            <span
              className="ocean-badge"
              style={{
                backgroundColor: "var(--color-primary-soft)",
                color: "var(--color-primary)",
                textTransform: "uppercase",
              }}
            >
              {user.role}
            </span>

            <span style={{ fontSize: "0.84rem", fontWeight: 600 }}>{user.full_name}</span>

            <button
              type="button"
              onClick={logout}
              style={{
                padding: "0.38rem 0.75rem",
                fontSize: "0.8rem",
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

      {/* Ctrl+K Command Palette Modal */}
      {paletteOpen && (
        <div
          onClick={() => setPaletteOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(7, 23, 43, 0.55)",
            backdropFilter: "blur(3px)",
            zIndex: 120,
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "center",
            padding: "12vh 1rem 1rem",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ocean-card"
            style={{
              width: "100%",
              maxWidth: "480px",
              padding: "0.75rem",
              boxShadow: "var(--shadow-lg)",
            }}
          >
            <input
              autoFocus
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Jump to a page (e.g. Roster, Staff, Analytics)…"
              style={{
                width: "100%",
                padding: "0.65rem 0.85rem",
                borderRadius: "0.5rem",
                fontSize: "0.9rem",
                marginBottom: "0.5rem",
              }}
            />
            <div style={{ display: "flex", flexDirection: "column", gap: "0.2rem", maxHeight: "280px", overflowY: "auto" }}>
              {filteredItems.map((item) => (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => {
                    navigate(item.to);
                    setPaletteOpen(false);
                    setSearch("");
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "0.6rem 0.75rem",
                    borderRadius: "0.5rem",
                    border: "none",
                    backgroundColor: "transparent",
                    color: "var(--color-text-main)",
                    cursor: "pointer",
                    textAlign: "left",
                    fontSize: "0.875rem",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "0.6rem" }}>
                    {item.icon}
                    {item.label}
                  </span>
                  <span style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>{item.group}</span>
                </button>
              ))}
              {filteredItems.length === 0 && (
                <div style={{ padding: "0.75rem", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
                  No matching pages found.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <style>{`
        @media (max-width: 900px) {
          .ocean-desktop-sidebar { display: none !important; }
          .ocean-mobile-menu-btn { display: inline-flex !important; }
        }
      `}</style>
    </div>
  );
}
