import { useEffect, useState } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./components/AppShell";
import { AuthProvider } from "./context/AuthContext";
import AnalyticsPage from "./pages/AnalyticsPage";
import LeaveManagementPage from "./pages/LeaveManagementPage";
import LoginPage from "./pages/LoginPage";
import RosterPage from "./pages/RosterPage";
import ShiftCoveragePage from "./pages/ShiftCoveragePage";
import StaffManagementPage from "./pages/StaffManagementPage";
import WorkplaceSetupPage from "./pages/WorkplaceSetupPage";
feature/SC-304-employee-self-service
import MySchedulePage from "./pages/MySchedulePage";

develop

const API_BASE = "http://localhost:8000";

interface DashboardSummary {
  active_staff_count: number;
  total_saved_versions: number;
  published_versions_count: number;
  fairness_score: number;
  total_regular_hours: number;
  total_overtime_hours: number;
  grand_total_cost_lkr: number;
  compliance_valid: boolean;
  compliance_violation_count: number;
}

function ScoreRing({ value, color, label }: { value: number; color: string; label: string }) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, value));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "0.875rem" }}>
      <svg width={84} height={84} viewBox="0 0 84 84" role="img" aria-label={`${label}: ${clamped.toFixed(0)} out of 100`}>
        <circle
          cx={42}
          cy={42}
          r={radius}
          fill="none"
          stroke="var(--color-border)"
          strokeWidth={8}
        />
        <circle
          cx={42}
          cy={42}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={8}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 42 42)"
        />
        <text
          x={42}
          y={46}
          textAnchor="middle"
          fontSize="16"
          fontWeight="600"
          fill="var(--color-text-main)"
          className="tabular-nums"
        >
          {clamped.toFixed(0)}
        </text>
      </svg>
      <div>
        <div style={{ fontSize: "15px", fontWeight: 600, color: "var(--color-text-main)" }}>{label}</div>
        <div style={{ fontSize: "12px", color: "var(--color-text-muted)", marginTop: "0.2rem" }}>
          Score out of 100
        </div>
      </div>
    </div>
  );
}

function DashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${API_BASE}/api/analytics/summary`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setSummary(data))
      .catch(() => setSummary(null))
      .finally(() => setLoading(false));
  }, []);

  const quickLinks = [
    {
      to: "/roster",
      title: "Generate roster",
      desc: "Run CP-SAT optimisation with SL-2026-v1 rules, lock shifts, or auto-repair absences.",
      accent: "var(--color-primary)",
      bg: "var(--color-primary-soft)",
    },
    {
      to: "/staff",
      title: "Manage staff",
      desc: "Update employee contracts, active status, hourly rates, and required skills.",
      accent: "var(--color-accent)",
      bg: "var(--color-accent-soft)",
    },
    {
      to: "/leaves",
      title: "Review leave requests",
      desc: "Approve or reject absences so CP-SAT excludes unavailable workers automatically.",
      accent: "var(--data-overtime)",
      bg: "var(--color-warning-bg)",
    },
    {
      to: "/analytics",
      title: "Open fairness & cost analytics",
      desc: "Inspect overtime hours, LKR payroll estimates, and statutory audit history.",
      accent: "var(--data-night)",
      bg: "var(--color-secondary-soft)",
    },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      {/* Hero Banner */}
      <section
        style={{
          background: "linear-gradient(125deg, #07172b 0%, #0c2340 52%, #0891b2 100%)",
          color: "#f8fafc",
          borderRadius: "var(--radius-lg)",
          padding: "24px",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "16px",
          boxShadow: "var(--shadow-md)",
        }}
      >
        <div style={{ maxWidth: "620px" }}>
          <span
            className="ocean-badge"
            style={{
              backgroundColor: "rgba(94, 234, 212, 0.16)",
              color: "#5eead4",
              borderColor: "rgba(94, 234, 212, 0.35)",
              marginBottom: "10px",
            }}
          >
            Rule pack: SL-2026-v1
          </span>
          <h1 style={{ fontSize: "24px", fontWeight: 600, margin: 0, lineHeight: 1.25 }}>
            ShiftCore operations overview
          </h1>
          <p style={{ fontSize: "14px", color: "#cbd5e1", margin: "8px 0 0 0", lineHeight: 1.55 }}>
            Monitor statutory compliance, workforce fairness, and estimated payroll costs in one place.
          </p>
        </div>

        <Link
          to="/roster"
          className="ocean-btn-primary"
          style={{
            display: "inline-flex",
            alignItems: "center",
            padding: "0 20px",
            textDecoration: "none",
            fontSize: "14px",
          }}
        >
          Generate roster
        </Link>
      </section>

      {/* KPI Summary Row */}
      <section
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
          gap: "16px",
        }}
      >
        {loading ? (
          [1, 2, 3, 4].map((i) => (
            <div key={i} className="ocean-card" style={{ padding: "20px" }}>
              <div className="ocean-skeleton" style={{ height: 12, width: "50%", marginBottom: 12 }} />
              <div className="ocean-skeleton" style={{ height: 28, width: "70%", marginBottom: 8 }} />
              <div className="ocean-skeleton" style={{ height: 12, width: "60%" }} />
            </div>
          ))
        ) : (
          <>
            <div className="ocean-card" style={{ padding: "20px", borderTop: "3px solid var(--data-regular)" }}>
              <div style={{ fontSize: "12px", color: "var(--color-text-muted)", fontWeight: 600, textTransform: "uppercase" }}>
                Active staff
              </div>
              <div className="tabular-nums" style={{ fontSize: "28px", fontWeight: 600, marginTop: "6px" }}>
                {summary?.active_staff_count ?? 0}
              </div>
              <div style={{ fontSize: "12px", color: "var(--color-text-muted)", marginTop: "4px" }}>
                Ready for scheduling
              </div>
            </div>

            <div className="ocean-card" style={{ padding: "20px", borderTop: "3px solid var(--data-weekend)" }}>
              <div style={{ fontSize: "12px", color: "var(--color-text-muted)", fontWeight: 600, textTransform: "uppercase" }}>
                Compliance status
              </div>
              <div
                style={{
                  fontSize: "20px",
                  fontWeight: 600,
                  marginTop: "10px",
                  color: summary?.compliance_valid ? "var(--color-success-text)" : "var(--color-danger-text)",
                }}
              >
                {summary?.compliance_valid ? "Compliant" : `${summary?.compliance_violation_count ?? 0} rule violations`}
              </div>
              <div style={{ fontSize: "12px", color: "var(--color-text-muted)", marginTop: "4px" }}>
                {summary?.published_versions_count ?? 0} published of {summary?.total_saved_versions ?? 0} saved
              </div>
            </div>

            <div className="ocean-card" style={{ padding: "20px", borderTop: "3px solid var(--data-overtime)" }}>
              <div style={{ fontSize: "12px", color: "var(--color-text-muted)", fontWeight: 600, textTransform: "uppercase" }}>
                Overtime hours
              </div>
              <div className="tabular-nums" style={{ fontSize: "28px", fontWeight: 600, marginTop: "6px" }}>
                {(summary?.total_overtime_hours ?? 0).toFixed(1)}h
              </div>
              <div style={{ fontSize: "12px", color: "var(--color-text-muted)", marginTop: "4px" }}>
                Regular: {(summary?.total_regular_hours ?? 0).toFixed(1)}h
              </div>
            </div>

            <div className="ocean-card" style={{ padding: "20px", borderTop: "3px solid var(--data-holiday)" }}>
              <div style={{ fontSize: "12px", color: "var(--color-text-muted)", fontWeight: 600, textTransform: "uppercase" }}>
                Estimated payroll
              </div>
              <div className="tabular-nums" style={{ fontSize: "22px", fontWeight: 600, marginTop: "10px" }}>
                LKR {(summary?.grand_total_cost_lkr ?? 0).toLocaleString("en-LK", { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: "12px", color: "var(--color-text-muted)", marginTop: "4px" }}>
                Latest saved version
              </div>
            </div>
          </>
        )}
      </section>

      {/* Score Rings */}
      {!loading && summary && (
        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: "16px",
          }}
        >
          <div className="ocean-card" style={{ padding: "20px" }}>
            <ScoreRing value={summary.fairness_score} color="var(--data-weekend)" label="Fairness score" />
          </div>
          <div className="ocean-card" style={{ padding: "20px" }}>
            <ScoreRing
              value={summary.compliance_valid ? 100 : Math.max(0, 100 - summary.compliance_violation_count * 15)}
              color={summary.compliance_valid ? "var(--data-regular)" : "var(--color-danger-text)"}
              label="Compliance health"
            />
          </div>
        </section>
      )}

      {/* Quick Actions Grid */}
      <section>
        <h2 style={{ fontSize: "18px", fontWeight: 600, margin: "0 0 12px 0" }}>
          Quick actions
        </h2>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: "16px",
          }}
        >
          {quickLinks.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="ocean-card ocean-card-clickable"
              style={{
                padding: "20px",
                textDecoration: "none",
                color: "var(--color-text-main)",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <span
                style={{
                  width: 34,
                  height: 6,
                  borderRadius: 999,
                  backgroundColor: item.accent,
                }}
              />
              <div style={{ fontSize: "15px", fontWeight: 600 }}>{item.title}</div>
              <div style={{ fontSize: "13px", color: "var(--color-text-muted)", lineHeight: 1.5 }}>
                {item.desc}
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<AppShell><DashboardPage /></AppShell>} />
          <Route path="/workplace" element={<AppShell><WorkplaceSetupPage /></AppShell>} />
          <Route path="/staff" element={<AppShell><StaffManagementPage /></AppShell>} />
          <Route path="/shifts" element={<AppShell><ShiftCoveragePage /></AppShell>} />
          <Route path="/leaves" element={<AppShell><LeaveManagementPage /></AppShell>} />
          <Route path="/roster" element={<AppShell><RosterPage /></AppShell>} />
          <Route path="/analytics" element={<AppShell><AnalyticsPage /></AppShell>} />
          <Route path="*" element={<Navigate to="/" replace />} />
 feature/SC-304-employee-self-service
          <Route path="/my-schedule"element={<AppShell><MySchedulePage /></AppShell>}/>

 develop
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
