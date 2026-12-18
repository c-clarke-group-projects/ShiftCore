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

function ScoreRing({ value, color, label, subtext }: { value: number; color: string; label: string; subtext: string }) {
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, value));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
      <svg width={90} height={90} viewBox="0 0 90 90" role="img" aria-label={`${label}: ${clamped.toFixed(1)} out of 100`}>
        <circle cx={45} cy={45} r={radius} fill="none" stroke="var(--color-border)" strokeWidth={8} />
        <circle
          cx={45}
          cy={45}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={8}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 45 45)"
        />
        <text
          x={45}
          y={50}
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
        <div style={{ fontSize: "15px", fontWeight: 600 }}>{label}</div>
        <div style={{ fontSize: "12px", color: "var(--color-text-muted)", marginTop: "4px" }}>{subtext}</div>
      </div>
    </div>
  );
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
        throw new Error(`Could not load analytics (HTTP ${res.status}). Check that the backend server is running.`);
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

  const totalHours = data ? data.total_regular_hours + data.total_overtime_hours + data.total_weekly_holiday_hours + data.total_poya_holiday_hours : 0;
  const regPct = totalHours > 0 && data ? (data.total_regular_hours / totalHours) * 100 : 0;
  const otPct = totalHours > 0 && data ? (data.total_overtime_hours / totalHours) * 100 : 0;
  const wkndPct = totalHours > 0 && data ? (data.total_weekly_holiday_hours / totalHours) * 100 : 0;
  const poyaPct = totalHours > 0 && data ? (data.total_poya_holiday_hours / totalHours) * 100 : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      {/* Top Header & Filter */}
      <section
        className="ocean-card"
        style={{
          padding: "20px 24px",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
        }}
      >
        <div>
          <h1 style={{ fontSize: "24px", fontWeight: 600, margin: 0 }}>
            Fairness, overtime cost &amp; compliance
          </h1>
          <p style={{ color: "var(--color-text-muted)", fontSize: "14px", margin: "4px 0 0 0" }}>
            Payroll estimates (LKR), shift equity, and SL-2026-v1 audit history.
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
          <label htmlFor="analytics-version-select" style={{ fontSize: "12px", fontWeight: 600, color: "var(--color-text-muted)" }}>
            Roster version
          </label>
          <select
            id="analytics-version-select"
            value={selectedVersionId}
            onChange={(e) => handleVersionChange(e.target.value)}
            style={{
              padding: "0 12px",
              borderRadius: "var(--radius-sm)",
              fontSize: "13px",
            }}
          >
            {data?.version_history_audit.length ? (
              data.version_history_audit.map((v) => (
                <option key={v.version_id} value={v.version_id}>
                  {v.roster_name} (v{v.version_number} • {v.is_published ? "Published" : "Draft"})
                </option>
              ))
            ) : (
              <option value="">No saved versions yet</option>
            )}
          </select>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          style={{
            padding: "14px 16px",
            borderRadius: "var(--radius-sm)",
            backgroundColor: "var(--color-danger-bg)",
            border: "1px solid var(--color-danger-border)",
            color: "var(--color-danger-text)",
            fontSize: "14px",
          }}
        >
          {error}
        </div>
      )}

      {loading && !data ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "16px" }}>
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="ocean-card" style={{ padding: "20px" }}>
              <div className="ocean-skeleton" style={{ height: 14, width: "45%", marginBottom: 14 }} />
              <div className="ocean-skeleton" style={{ height: 30, width: "70%", marginBottom: 10 }} />
              <div className="ocean-skeleton" style={{ height: 12, width: "55%" }} />
            </div>
          ))}
        </div>
      ) : (
        data && (
          <>
            {/* KPI Summary Row */}
            <section
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                gap: "16px",
              }}
            >
              <div className="ocean-card" style={{ padding: "20px" }}>
                <ScoreRing
                  value={data.fairness_score}
                  color="var(--data-weekend)"
                  label="Fairness score"
                  subtext={`Night spread: ${data.night_shift_spread} • Weekend: ${data.weekend_shift_spread}`}
                />
              </div>

              <div className="ocean-card" style={{ padding: "20px" }}>
                <ScoreRing
                  value={data.compliance_valid ? 100 : Math.max(0, 100 - data.compliance_violation_count * 15)}
                  color={data.compliance_valid ? "var(--data-regular)" : "var(--color-danger-text)"}
                  label={data.compliance_valid ? "Compliant" : `${data.compliance_violation_count} rule violations`}
                  subtext={`${data.published_versions_count} published / ${data.total_saved_versions} saved`}
                />
              </div>

              <div className="ocean-card" style={{ padding: "20px", borderTop: "3px solid var(--data-overtime)" }}>
                <div style={{ fontSize: "12px", color: "var(--color-text-muted)", fontWeight: 600, textTransform: "uppercase" }}>
                  Estimated payroll cost
                </div>
                <div className="tabular-nums" style={{ fontSize: "24px", fontWeight: 600, marginTop: "8px" }}>
                  LKR {data.grand_total_cost_lkr.toLocaleString("en-LK", { minimumFractionDigits: 2 })}
                </div>
                <div className="tabular-nums" style={{ fontSize: "12px", color: "var(--color-text-muted)", marginTop: "6px" }}>
                  Overtime (1.5x): LKR {data.overtime_cost_lkr.toLocaleString("en-LK")} • Holiday: LKR {data.holiday_premium_lkr.toLocaleString("en-LK")}
                </div>
              </div>

              <div className="ocean-card" style={{ padding: "20px", borderTop: "3px solid var(--data-regular)" }}>
                <div style={{ fontSize: "12px", color: "var(--color-text-muted)", fontWeight: 600, textTransform: "uppercase" }}>
                  Total hours
                </div>
                <div className="tabular-nums" style={{ fontSize: "24px", fontWeight: 600, marginTop: "8px" }}>
                  {totalHours.toFixed(1)} hrs
                </div>
                <div className="tabular-nums" style={{ fontSize: "12px", color: "var(--color-text-muted)", marginTop: "6px" }}>
                  Regular: {data.total_regular_hours.toFixed(1)}h • Overtime: {data.total_overtime_hours.toFixed(1)}h
                </div>
              </div>
            </section>

            {/* Stacked Hours Breakdown Chart */}
            <section className="ocean-card" style={{ padding: "20px 24px" }}>
              <h2 style={{ fontSize: "18px", fontWeight: 600, margin: "0 0 14px 0" }}>
                Hours mix breakdown
              </h2>
              <div
                role="img"
                aria-label={`Regular ${data.total_regular_hours.toFixed(1)} hours, Overtime ${data.total_overtime_hours.toFixed(1)} hours, Weekend ${data.total_weekly_holiday_hours.toFixed(1)} hours, Holiday ${data.total_poya_holiday_hours.toFixed(1)} hours`}
                style={{
                  height: "24px",
                  width: "100%",
                  borderRadius: "999px",
                  overflow: "hidden",
                  display: "flex",
                  backgroundColor: "var(--color-bg-subtle)",
                  border: "1px solid var(--color-border)",
                }}
              >
                {regPct > 0 && <div style={{ width: `${regPct}%`, backgroundColor: "var(--data-regular)" }} title={`Regular: ${data.total_regular_hours.toFixed(1)}h`} />}
                {otPct > 0 && <div style={{ width: `${otPct}%`, backgroundColor: "var(--data-overtime)" }} title={`Overtime: ${data.total_overtime_hours.toFixed(1)}h`} />}
                {wkndPct > 0 && <div style={{ width: `${wkndPct}%`, backgroundColor: "var(--data-weekend)" }} title={`Weekly holiday: ${data.total_weekly_holiday_hours.toFixed(1)}h`} />}
                {poyaPct > 0 && <div style={{ width: `${poyaPct}%`, backgroundColor: "var(--data-holiday)" }} title={`Poya holiday: ${data.total_poya_holiday_hours.toFixed(1)}h`} />}
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "16px", marginTop: "12px", fontSize: "12px" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: "var(--data-regular)" }} />
                  Regular: <strong className="tabular-nums">{data.total_regular_hours.toFixed(1)}h</strong>
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: "var(--data-overtime)" }} />
                  Overtime: <strong className="tabular-nums">{data.total_overtime_hours.toFixed(1)}h</strong>
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: "var(--data-weekend)" }} />
                  Weekend holiday: <strong className="tabular-nums">{data.total_weekly_holiday_hours.toFixed(1)}h</strong>
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: "var(--data-holiday)" }} />
                  Poya holiday: <strong className="tabular-nums">{data.total_poya_holiday_hours.toFixed(1)}h</strong>
                </span>
              </div>
            </section>

            {/* Per-Employee Equity Table */}
            <section className="ocean-card" style={{ padding: "20px 24px", overflowX: "auto" }}>
              <h2 style={{ fontSize: "18px", fontWeight: 600, margin: "0 0 14px 0" }}>
                Per-employee shift equity &amp; overtime
              </h2>
              {data.staff_analytics.length === 0 ? (
                <p style={{ color: "var(--color-text-muted)", fontSize: "14px" }}>
                  Generate and save a roster version in Roster Planner to see per-employee analytics.
                </p>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "14px" }}>
                  <thead>
                    <tr>
                      <th className="ocean-table-th" style={{ textAlign: "left" }}>Emp code</th>
                      <th className="ocean-table-th" style={{ textAlign: "left" }}>Staff name</th>
                      <th className="ocean-table-th" style={{ textAlign: "center" }}>Shifts</th>
                      <th className="ocean-table-th" style={{ textAlign: "center" }}>Nights</th>
                      <th className="ocean-table-th" style={{ textAlign: "center" }}>Weekends</th>
                      <th className="ocean-table-th" style={{ textAlign: "right" }}>Reg hrs</th>
                      <th className="ocean-table-th" style={{ textAlign: "right" }}>OT hrs</th>
                      <th className="ocean-table-th" style={{ textAlign: "right" }}>Est. cost (LKR)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.staff_analytics.map((row) => (
                      <tr key={row.staff_id} style={{ borderBottom: "1px solid var(--color-border)" }}>
                        <td className="tabular-nums" style={{ padding: "12px 14px", fontWeight: 600 }}>{row.employee_code}</td>
                        <td style={{ padding: "12px 14px" }}>
                          <div style={{ fontWeight: 600 }}>{row.staff_name}</div>
                          <div style={{ fontSize: "12px", color: "var(--color-text-muted)" }}>{row.role_title}</div>
                        </td>
                        <td className="tabular-nums" style={{ padding: "12px 14px", textAlign: "center" }}>{row.total_shifts}</td>
                        <td className="tabular-nums" style={{ padding: "12px 14px", textAlign: "center", color: "var(--data-night)", fontWeight: 600 }}>{row.night_shifts}</td>
                        <td className="tabular-nums" style={{ padding: "12px 14px", textAlign: "center", color: "var(--data-weekend)", fontWeight: 600 }}>{row.weekend_shifts}</td>
                        <td className="tabular-nums" style={{ padding: "12px 14px", textAlign: "right" }}>{row.regular_hours.toFixed(1)}h</td>
                        <td className="tabular-nums" style={{ padding: "12px 14px", textAlign: "right", color: row.overtime_hours > 0 ? "var(--data-overtime)" : "inherit" }}>{row.overtime_hours.toFixed(1)}h</td>
                        <td className="tabular-nums" style={{ padding: "12px 14px", textAlign: "right", fontWeight: 600 }}>
                          {row.total_cost_lkr.toLocaleString("en-LK", { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            {/* Saved Versions Audit History */}
            <section className="ocean-card" style={{ padding: "20px 24px", overflowX: "auto" }}>
              <h2 style={{ fontSize: "18px", fontWeight: 600, margin: "0 0 14px 0" }}>
                Saved roster versions &amp; audit history
              </h2>
              {data.version_history_audit.length === 0 ? (
                <p style={{ color: "var(--color-text-muted)", fontSize: "14px" }}>
                  No saved roster versions yet.
                </p>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "14px" }}>
                  <thead>
                    <tr>
                      <th className="ocean-table-th" style={{ textAlign: "left" }}>Roster</th>
                      <th className="ocean-table-th" style={{ textAlign: "center" }}>Version</th>
                      <th className="ocean-table-th" style={{ textAlign: "center" }}>Status</th>
                      <th className="ocean-table-th" style={{ textAlign: "center" }}>Regime</th>
                      <th className="ocean-table-th" style={{ textAlign: "center" }}>Assignments</th>
                      <th className="ocean-table-th" style={{ textAlign: "center" }}>Audit verdict</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.version_history_audit.map((v) => (
                      <tr key={v.version_id} style={{ borderBottom: "1px solid var(--color-border)" }}>
                        <td style={{ padding: "12px 14px", fontWeight: 600 }}>{v.roster_name}</td>
                        <td className="tabular-nums" style={{ padding: "12px 14px", textAlign: "center" }}>v{v.version_number}</td>
                        <td style={{ padding: "12px 14px", textAlign: "center" }}>
                          <span
                            className="ocean-badge"
                            style={{
                              backgroundColor: v.is_published ? "var(--color-success-bg)" : "var(--color-neutral-bg)",
                              color: v.is_published ? "var(--color-success-text)" : "var(--color-neutral-text)",
                              borderColor: v.is_published ? "var(--color-success-border)" : "var(--color-neutral-border)",
                            }}
                          >
                            {v.is_published ? "Published" : "Draft"}
                          </span>
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "center" }}>{v.regime}</td>
                        <td className="tabular-nums" style={{ padding: "12px 14px", textAlign: "center" }}>{v.total_assignments}</td>
                        <td style={{ padding: "12px 14px", textAlign: "center" }}>
                          <span
                            className="ocean-badge"
                            style={{
                              backgroundColor: v.is_compliant ? "var(--color-success-bg)" : "var(--color-danger-bg)",
                              color: v.is_compliant ? "var(--color-success-text)" : "var(--color-danger-text)",
                              borderColor: v.is_compliant ? "var(--color-success-border)" : "var(--color-danger-border)",
                            }}
                          >
                            {v.is_compliant ? "Compliant" : `${v.violation_count} rule violations`}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <p style={{ fontSize: "12px", color: "var(--color-text-muted)", margin: "14px 0 0 0" }}>
                Rule pack: SL-2026-v1 • Supports decisions, not legal advice.
              </p>
            </section>
          </>
        )
      )}
    </div>
  );
}
