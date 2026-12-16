import { useEffect, useState } from "react";

const API_BASE = "http://localhost:8000";

interface StaffAnalyticsRow {
  staff_id: number;
  employee_code: string;
  staff_name: string;
  role_title: string;
  total_shifts: number;
  night_shifts: number;
  weekend_shifts: number;
  regular_hours: number;
  overtime_hours: number;
  weekly_holiday_hours: number;
  poya_holiday_hours: number;
  total_cost_lkr: number;
}

interface VersionComplianceRow {
  version_id: number;
  roster_id: number;
  roster_name: string;
  version_number: number;
  regime: string;
  is_published: boolean;
  total_assignments: number;
  is_compliant: boolean;
  violation_count: number;
}

interface AnalyticsSummary {
  active_staff_count: number;
  total_saved_versions: number;
  published_versions_count: number;
  analyzed_version_id: number | null;
  analyzed_roster_name: string | null;
  analyzed_version_number: number | null;
  analyzed_regime: string | null;
  analyzed_is_published: boolean;
  fairness_score: number;
  night_shift_spread: number;
  weekend_shift_spread: number;
  total_regular_hours: number;
  total_overtime_hours: number;
  total_weekly_holiday_hours: number;
  total_poya_holiday_hours: number;
  grand_total_cost_lkr: number;
  overtime_cost_lkr: number;
  holiday_premium_lkr: number;
  night_allowance_lkr: number;
  compliance_valid: boolean;
  compliance_violation_count: number;
  staff_analytics: StaffAnalyticsRow[];
  version_history_audit: VersionComplianceRow[];
}

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");

  const fetchAnalytics = async (versionIdParam?: string) => {
    setLoading(true);
    setError("");
    try {
      const query = versionIdParam ? `?version_id=${encodeURIComponent(versionIdParam)}` : "";
      const res = await fetch(`${API_BASE}/api/analytics/summary${query}`);
      if (!res.ok) {
        throw new Error(`Failed to load analytics (${res.status})`);
      }
      const body: AnalyticsSummary = await res.json();
      setData(body);
      if (body.analyzed_version_id && !versionIdParam) {
        setSelectedVersionId(String(body.analyzed_version_id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to fetch analytics summary.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchAnalytics();
  }, []);

  const handleVersionChange = (nextId: string) => {
    setSelectedVersionId(nextId);
    void fetchAnalytics(nextId);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      {/* Header & Version Filter */}
      <div
        style={{
          backgroundColor: "var(--color-bg-surface)",
          border: "1px solid var(--color-border)",
          borderRadius: "0.75rem",
          padding: "1.25rem",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "0.75rem",
        }}
      >
        <div>
          <h1 style={{ fontSize: "1.25rem", fontWeight: 700, margin: 0 }}>
            Workforce Fairness, Overtime Cost &amp; Compliance Analytics
          </h1>
          <p style={{ color: "var(--color-text-muted)", fontSize: "0.875rem", marginTop: "0.25rem" }}>
            Statutory payroll cost breakdown (LKR), night/weekend equity, and SL-2026-v1 audit history.
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem" }}>
          <label htmlFor="analytics-version-select" style={{ fontSize: "0.8125rem", fontWeight: 600 }}>
            Roster Version:
          </label>
          <select
            id="analytics-version-select"
            value={selectedVersionId}
            onChange={(e) => handleVersionChange(e.target.value)}
            style={{
              padding: "0.45rem 0.75rem",
              borderRadius: "0.5rem",
              border: "1px solid var(--color-border)",
              fontSize: "0.8125rem",
              backgroundColor: "#ffffff",
            }}
          >
            {data?.version_history_audit.length ? (
              data.version_history_audit.map((v) => (
                <option key={v.version_id} value={v.version_id}>
                  {v.roster_name} (v{v.version_number} • {v.is_published ? "PUBLISHED" : "DRAFT"})
                </option>
              ))
            ) : (
              <option value="">No saved versions yet</option>
            )}
          </select>
        </div>
      </div>

      {error && (
        <div
          style={{
            padding: "0.875rem 1rem",
            borderRadius: "0.5rem",
            backgroundColor: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#991b1b",
            fontSize: "0.875rem",
          }}
        >
          {error}
        </div>
      )}

      {loading && !data ? (
        <div style={{ padding: "2rem", textAlign: "center", color: "var(--color-text-muted)" }}>
          Loading workforce analytics...
        </div>
      ) : (
        data && (
          <>
            {/* KPI Summary Cards */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: "1rem",
              }}
            >
              <div
                style={{
                  backgroundColor: "var(--color-bg-surface)",
                  border: "1px solid var(--color-border)",
                  borderRadius: "0.75rem",
                  padding: "1rem",
                }}
              >
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", fontWeight: 600 }}>
                  FAIRNESS SCORE
                </div>
                <div style={{ fontSize: "1.625rem", fontWeight: 700, color: "#0f766e", marginTop: "0.25rem" }}>
                  {data.fairness_score.toFixed(1)} / 100
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.25rem" }}>
                  Night spread: {data.night_shift_spread} | Weekend spread: {data.weekend_shift_spread}
                </div>
              </div>

              <div
                style={{
                  backgroundColor: "var(--color-bg-surface)",
                  border: "1px solid var(--color-border)",
                  borderRadius: "0.75rem",
                  padding: "1rem",
                }}
              >
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", fontWeight: 600 }}>
                  ESTIMATED PAYROLL COST
                </div>
                <div style={{ fontSize: "1.625rem", fontWeight: 700, color: "#0f172a", marginTop: "0.25rem" }}>
                  LKR {data.grand_total_cost_lkr.toLocaleString("en-LK", { minimumFractionDigits: 2 })}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.25rem" }}>
                  OT (1.5x): LKR {data.overtime_cost_lkr.toLocaleString()} | Holiday: LKR {data.holiday_premium_lkr.toLocaleString()}
                </div>
              </div>

              <div
                style={{
                  backgroundColor: "var(--color-bg-surface)",
                  border: "1px solid var(--color-border)",
                  borderRadius: "0.75rem",
                  padding: "1rem",
                }}
              >
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", fontWeight: 600 }}>
                  HOURS DISTRIBUTION
                </div>
                <div style={{ fontSize: "1.625rem", fontWeight: 700, color: "#1d4ed8", marginTop: "0.25rem" }}>
                  {(data.total_regular_hours + data.total_overtime_hours).toFixed(1)} hrs
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.25rem" }}>
                  Regular: {data.total_regular_hours.toFixed(1)}h | Overtime: {data.total_overtime_hours.toFixed(1)}h
                </div>
              </div>

              <div
                style={{
                  backgroundColor: "var(--color-bg-surface)",
                  border: "1px solid var(--color-border)",
                  borderRadius: "0.75rem",
                  padding: "1rem",
                }}
              >
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", fontWeight: 600 }}>
                  SL-2026-v1 COMPLIANCE
                </div>
                <div
                  style={{
                    fontSize: "1.5rem",
                    fontWeight: 700,
                    color: data.compliance_valid ? "#15803d" : "#b91c1c",
                    marginTop: "0.25rem",
                  }}
                >
                  {data.compliance_valid ? "COMPLIANT (0 Violations)" : `${data.compliance_violation_count} Violations`}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.25rem" }}>
                  Published Versions: {data.published_versions_count} / {data.total_saved_versions} saved
                </div>
              </div>
            </div>

            {/* Per-Employee Fairness & Payroll Table */}
            <div
              style={{
                backgroundColor: "var(--color-bg-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: "0.75rem",
                padding: "1.25rem",
                overflowX: "auto",
              }}
            >
              <h2 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "0.75rem" }}>
                Per-Employee Shift Equity &amp; Overtime Breakdown
              </h2>
              {data.staff_analytics.length === 0 ? (
                <p style={{ color: "var(--color-text-muted)", fontSize: "0.875rem" }}>
                  Generate and save a roster version in Roster Planner to view per-employee analytics.
                </p>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
                  <thead>
                    <tr style={{ backgroundColor: "#f8fafc", borderBottom: "1px solid var(--color-border)" }}>
                      <th style={{ textAlign: "left", padding: "0.625rem" }}>Emp Code</th>
                      <th style={{ textAlign: "left", padding: "0.625rem" }}>Staff Name</th>
                      <th style={{ textAlign: "center", padding: "0.625rem" }}>Shifts</th>
                      <th style={{ textAlign: "center", padding: "0.625rem" }}>Nights</th>
                      <th style={{ textAlign: "center", padding: "0.625rem" }}>Weekends</th>
                      <th style={{ textAlign: "right", padding: "0.625rem" }}>Reg Hrs</th>
                      <th style={{ textAlign: "right", padding: "0.625rem" }}>OT Hrs</th>
                      <th style={{ textAlign: "right", padding: "0.625rem" }}>Est. Cost (LKR)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.staff_analytics.map((row) => (
                      <tr key={row.staff_id} style={{ borderBottom: "1px solid var(--color-border)" }}>
                        <td style={{ padding: "0.625rem", fontWeight: 600 }}>{row.employee_code}</td>
                        <td style={{ padding: "0.625rem" }}>
                          <div>{row.staff_name}</div>
                          <div style={{ fontSize: "0.72rem", color: "var(--color-text-muted)" }}>{row.role_title}</div>
                        </td>
                        <td style={{ padding: "0.625rem", textAlign: "center" }}>{row.total_shifts}</td>
                        <td style={{ padding: "0.625rem", textAlign: "center" }}>{row.night_shifts}</td>
                        <td style={{ padding: "0.625rem", textAlign: "center" }}>{row.weekend_shifts}</td>
                        <td style={{ padding: "0.625rem", textAlign: "right" }}>{row.regular_hours.toFixed(1)}h</td>
                        <td style={{ padding: "0.625rem", textAlign: "right" }}>{row.overtime_hours.toFixed(1)}h</td>
                        <td style={{ padding: "0.625rem", textAlign: "right", fontWeight: 600 }}>
                          {row.total_cost_lkr.toLocaleString("en-LK", { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Saved Roster Versions Compliance Audit Table */}
            <div
              style={{
                backgroundColor: "var(--color-bg-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: "0.75rem",
                padding: "1.25rem",
                overflowX: "auto",
              }}
            >
              <h2 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "0.75rem" }}>
                Saved Roster Versions &amp; Statutory Audit History
              </h2>
              {data.version_history_audit.length === 0 ? (
                <p style={{ color: "var(--color-text-muted)", fontSize: "0.875rem" }}>
                  No persisted roster versions found yet.
                </p>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
                  <thead>
                    <tr style={{ backgroundColor: "#f8fafc", borderBottom: "1px solid var(--color-border)" }}>
                      <th style={{ textAlign: "left", padding: "0.625rem" }}>Roster</th>
                      <th style={{ textAlign: "center", padding: "0.625rem" }}>Version</th>
                      <th style={{ textAlign: "center", padding: "0.625rem" }}>Status</th>
                      <th style={{ textAlign: "center", padding: "0.625rem" }}>Regime</th>
                      <th style={{ textAlign: "center", padding: "0.625rem" }}>Assignments</th>
                      <th style={{ textAlign: "center", padding: "0.625rem" }}>Audit Verdict</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.version_history_audit.map((v) => (
                      <tr key={v.version_id} style={{ borderBottom: "1px solid var(--color-border)" }}>
                        <td style={{ padding: "0.625rem", fontWeight: 600 }}>{v.roster_name}</td>
                        <td style={{ padding: "0.625rem", textAlign: "center" }}>v{v.version_number}</td>
                        <td style={{ padding: "0.625rem", textAlign: "center" }}>
                          <span
                            style={{
                              padding: "0.15rem 0.5rem",
                              borderRadius: "999px",
                              fontSize: "0.72rem",
                              fontWeight: 600,
                              backgroundColor: v.is_published ? "#dcfce7" : "#f1f5f9",
                              color: v.is_published ? "#166534" : "#475569",
                            }}
                          >
                            {v.is_published ? "PUBLISHED" : "DRAFT"}
                          </span>
                        </td>
                        <td style={{ padding: "0.625rem", textAlign: "center" }}>{v.regime}</td>
                        <td style={{ padding: "0.625rem", textAlign: "center" }}>{v.total_assignments}</td>
                        <td
                          style={{
                            padding: "0.625rem",
                            textAlign: "center",
                            fontWeight: 600,
                            color: v.is_compliant ? "#15803d" : "#b91c1c",
                          }}
                        >
                          {v.is_compliant ? "PASS" : `FAIL (${v.violation_count})`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )
      )}
    </div>
  );
}
