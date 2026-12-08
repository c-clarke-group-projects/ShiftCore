import { type FormEvent, useMemo, useState } from "react";
import apiClient from "../api/client";

type StatutoryRegime = "shop_and_office" | "factories_ordinance";

interface AssignmentItem {
  date: string;
  shift_type_id: number;
  shift_name: string;
  staff_id: number;
  employee_code: string;
  staff_name: string;
  net_minutes: number;
  is_night: boolean;
}

interface RosterGenerateResponse {
  status: "OPTIMAL" | "FEASIBLE" | "INFEASIBLE";
  rule_pack_version: string;
  regime: StatutoryRegime;
  total_assignments: number;
  assignments: AssignmentItem[];
  diagnostics: string[];
}

function getNextMondayISO(): string {
  const today = new Date();
  const day = today.getDay();
  const diff = day === 0 ? 1 : 8 - day;
  const nextMonday = new Date(today);
  nextMonday.setDate(today.getDate() + diff);
  return nextMonday.toISOString().slice(0, 10);
}

function buildDateRange(startISO: string, numDays: number): string[] {
  const dates: string[] = [];
  const base = new Date(`${startISO}T00:00:00`);
  for (let i = 0; i < numDays; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

function formatShortDay(isoDate: string): { weekday: string; dayLabel: string } {
  const d = new Date(`${isoDate}T00:00:00`);
  return {
    weekday: d.toLocaleDateString("en-US", { weekday: "short" }),
    dayLabel: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
  };
}

function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export default function RosterPage() {
  const [startDate, setStartDate] = useState<string>(getNextMondayISO);
  const [numDays, setNumDays] = useState<number>(7);
  const [regime, setRegime] = useState<StatutoryRegime>("shop_and_office");
  const [viewMode, setViewMode] = useState<"matrix" | "list">("matrix");
  const [shiftFilter, setShiftFilter] = useState<string>("ALL");

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [roster, setRoster] = useState<RosterGenerateResponse | null>(null);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setError("");

    try {
      const res = await apiClient.post<RosterGenerateResponse>("/rosters/generate", {
        start_date: startDate,
        num_days: Number(numDays),
        regime,
        time_limit_seconds: 8.0,
      });
      setRoster(res.data);
      setShiftFilter("ALL");
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(
        typeof detail === "string"
          ? detail
          : "Roster generation failed. Ensure backend API is running and staff/shifts are configured."
      );
    } finally {
      setGenerating(false);
    }
  };

  const dateColumns = useMemo(() => buildDateRange(startDate, numDays), [startDate, numDays]);

  const distinctShifts = useMemo(() => {
    if (!roster) return [];
    return Array.from(new Set(roster.assignments.map((a) => a.shift_name)));
  }, [roster]);

  const filteredAssignments = useMemo(() => {
    if (!roster) return [];
    if (shiftFilter === "ALL") return roster.assignments;
    return roster.assignments.filter((a) => a.shift_name === shiftFilter);
  }, [roster, shiftFilter]);

  const staffRows = useMemo(() => {
    if (!roster) return [];
    const byStaff = new Map<
      number,
      {
        staff_id: number;
        employee_code: string;
        staff_name: string;
        byDate: Map<string, AssignmentItem>;
        totalMinutes: number;
        nightCount: number;
      }
    >();

    for (const item of filteredAssignments) {
      let row = byStaff.get(item.staff_id);
      if (!row) {
        row = {
          staff_id: item.staff_id,
          employee_code: item.employee_code,
          staff_name: item.staff_name,
          byDate: new Map(),
          totalMinutes: 0,
          nightCount: 0,
        };
        byStaff.set(item.staff_id, row);
      }
      row.byDate.set(item.date, item);
      row.totalMinutes += item.net_minutes;
      if (item.is_night) row.nightCount += 1;
    }

    return Array.from(byStaff.values()).sort((a, b) =>
      a.employee_code.localeCompare(b.employee_code)
    );
  }, [roster, filteredAssignments]);

  const exportCsv = () => {
    if (!roster || roster.assignments.length === 0) return;
    const header = [
      "Date",
      "Employee Code",
      "Staff Name",
      "Shift Name",
      "Net Hours",
      "Night Shift",
      "Regime",
      "Rule Pack",
    ];
    const rows = roster.assignments.map((a) => [
      a.date,
      a.employee_code,
      `"${a.staff_name.replace(/"/g, '""')}"`,
      `"${a.shift_name.replace(/"/g, '""')}"`,
      (a.net_minutes / 60).toFixed(2),
      a.is_night ? "Yes" : "No",
      roster.regime,
      roster.rule_pack_version,
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `shiftcore-roster-${startDate}-${roster.regime}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* Solver Control Panel */}
      <section
        style={{
          backgroundColor: "var(--color-bg-surface)",
          border: "1px solid var(--color-border)",
          borderRadius: "0.75rem",
          padding: "1.5rem",
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "0.75rem",
            marginBottom: "1rem",
          }}
        >
          <div>
            <h1 style={{ fontSize: "1.25rem", fontWeight: 700 }}>
              CP-SAT Statutory Roster Generator
            </h1>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", marginTop: "0.2rem" }}>
              Generates feasible schedules enforcing Sri Lankan 11h rest (SL-HC-06), weekly rest days (SL-HC-04), and coverage quotas.
            </p>
          </div>
          <span
            style={{
              backgroundColor: "#dcfce7",
              color: "#166534",
              padding: "0.25rem 0.7rem",
              borderRadius: "999px",
              fontSize: "0.75rem",
              fontWeight: 700,
            }}
          >
            OR-Tools CP-SAT • SL-2026-v1
          </span>
        </div>

        <form
          onSubmit={handleGenerate}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "1rem",
            alignItems: "end",
          }}
        >
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.3rem" }}>
              Roster Start Date
            </label>
            <input
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              style={{
                width: "100%",
                padding: "0.5rem",
                borderRadius: "0.375rem",
                border: "1px solid var(--color-border)",
              }}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.3rem" }}>
              Horizon (Days)
            </label>
            <select
              value={numDays}
              onChange={(e) => setNumDays(Number(e.target.value))}
              style={{
                width: "100%",
                padding: "0.5rem",
                borderRadius: "0.375rem",
                border: "1px solid var(--color-border)",
              }}
            >
              <option value={7}>7 Days (1 Week)</option>
              <option value={14}>14 Days (2 Weeks)</option>
              <option value={28}>28 Days (4-Week Cycle)</option>
            </select>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.3rem" }}>
              Statutory Regime
            </label>
            <select
              value={regime}
              onChange={(e) => setRegime(e.target.value as StatutoryRegime)}
              style={{
                width: "100%",
                padding: "0.5rem",
                borderRadius: "0.375rem",
                border: "1px solid var(--color-border)",
              }}
            >
              <option value="shop_and_office">Shop & Office Act (45h/wk)</option>
              <option value="factories_ordinance">Factories Ordinance (48h/wk)</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={generating}
            style={{
              padding: "0.5625rem 1.25rem",
              borderRadius: "0.375rem",
              border: "none",
              backgroundColor: "var(--color-primary)",
              color: "#ffffff",
              fontWeight: 600,
              cursor: generating ? "wait" : "pointer",
            }}
          >
            {generating ? "Solving CP-SAT Model..." : "Generate Optimal Roster"}
          </button>
        </form>
      </section>

      {error && (
        <div
          style={{
            padding: "0.875rem 1rem",
            borderRadius: "0.5rem",
            backgroundColor: "var(--color-danger-bg)",
            color: "var(--color-danger-text)",
            fontSize: "0.875rem",
            fontWeight: 500,
          }}
        >
          {error}
        </div>
      )}

      {/* Infeasible Diagnostics Banner */}
      {roster && roster.status === "INFEASIBLE" && (
        <section
          style={{
            backgroundColor: "#fef2f2",
            border: "1px solid #fecaca",
            borderRadius: "0.75rem",
            padding: "1.25rem",
            color: "#991b1b",
          }}
        >
          <h2 style={{ fontSize: "1.0625rem", fontWeight: 700, marginBottom: "0.5rem" }}>
            Infeasible Schedule ({roster.rule_pack_version} • {roster.regime})
          </h2>
          <ul style={{ margin: "0 0 0 1.25rem", padding: 0, fontSize: "0.875rem", lineHeight: 1.6 }}>
            {roster.diagnostics.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Feasible / Optimal Output */}
      {roster && roster.status !== "INFEASIBLE" && (
        <>
          {/* Summary Bar */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "1rem",
              backgroundColor: "var(--color-bg-surface)",
              border: "1px solid var(--color-border)",
              borderRadius: "0.75rem",
              padding: "1rem 1.25rem",
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.75rem" }}>
              <span
                style={{
                  backgroundColor: "#dcfce7",
                  color: "#166534",
                  padding: "0.2rem 0.65rem",
                  borderRadius: "999px",
                  fontSize: "0.75rem",
                  fontWeight: 700,
                }}
              >
                {roster.status}
              </span>
              <span style={{ fontSize: "0.875rem", fontWeight: 600 }}>
                {roster.total_assignments} Shift Assignments • {staffRows.length} Active Staff Scheduled
              </span>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center" }}>
              <select
                value={shiftFilter}
                onChange={(e) => setShiftFilter(e.target.value)}
                style={{
                  padding: "0.375rem 0.6rem",
                  borderRadius: "0.375rem",
                  border: "1px solid var(--color-border)",
                  fontSize: "0.8125rem",
                }}
              >
                <option value="ALL">All Shifts</option>
                {distinctShifts.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setViewMode(viewMode === "matrix" ? "list" : "matrix")}
                style={{
                  padding: "0.375rem 0.75rem",
                  borderRadius: "0.375rem",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "#f8fafc",
                  fontSize: "0.8125rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {viewMode === "matrix" ? "Switch to List View" : "Switch to Matrix View"}
              </button>

              <button
                type="button"
                onClick={exportCsv}
                style={{
                  padding: "0.375rem 0.75rem",
                  borderRadius: "0.375rem",
                  border: "none",
                  backgroundColor: "var(--color-secondary)",
                  color: "#ffffff",
                  fontSize: "0.8125rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Export CSV
              </button>
            </div>
          </div>

          {/* Schedule Matrix or List Table */}
          <section
            style={{
              backgroundColor: "var(--color-bg-surface)",
              border: "1px solid var(--color-border)",
              borderRadius: "0.75rem",
              overflowX: "auto",
            }}
          >
            {viewMode === "matrix" ? (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
                <thead>
                  <tr style={{ backgroundColor: "#f1f5f9", textAlign: "left" }}>
                    <th style={{ padding: "0.75rem 1rem", minWidth: "170px" }}>Employee</th>
                    {dateColumns.map((d) => {
                      const { weekday, dayLabel } = formatShortDay(d);
                      return (
                        <th key={d} style={{ padding: "0.625rem 0.5rem", textAlign: "center", minWidth: "96px" }}>
                          <div style={{ fontWeight: 700 }}>{weekday}</div>
                          <div style={{ fontSize: "0.7rem", color: "var(--color-text-muted)" }}>{dayLabel}</div>
                        </th>
                      );
                    })}
                    <th style={{ padding: "0.75rem 0.875rem", textAlign: "right" }}>Total Hrs</th>
                  </tr>
                </thead>
                <tbody>
                  {staffRows.map((row) => (
                    <tr key={row.staff_id} style={{ borderTop: "1px solid var(--color-border)" }}>
                      <td style={{ padding: "0.625rem 1rem" }}>
                        <div style={{ fontWeight: 600 }}>{row.staff_name}</div>
                        <div style={{ fontSize: "0.7rem", color: "var(--color-text-muted)" }}>
                          {row.employee_code}
                        </div>
                      </td>
                      {dateColumns.map((d) => {
                        const cell = row.byDate.get(d);
                        return (
                          <td key={d} style={{ padding: "0.5rem", textAlign: "center" }}>
                            {cell ? (
                              <span
                                style={{
                                  display: "inline-block",
                                  padding: "0.25rem 0.5rem",
                                  borderRadius: "0.375rem",
                                  fontWeight: 600,
                                  fontSize: "0.75rem",
                                  backgroundColor: cell.is_night ? "#e0e7ff" : "#ccfbf1",
                                  color: cell.is_night ? "#3730a3" : "#115e59",
                                }}
                              >
                                {cell.shift_name}
                              </span>
                            ) : (
                              <span
                                style={{
                                  display: "inline-block",
                                  padding: "0.2rem 0.45rem",
                                  borderRadius: "0.375rem",
                                  fontSize: "0.7rem",
                                  color: "#64748b",
                                  backgroundColor: "#f8fafc",
                                }}
                              >
                                OFF
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td style={{ padding: "0.625rem 0.875rem", textAlign: "right", fontWeight: 700 }}>
                        {formatHours(row.totalMinutes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
                <thead>
                  <tr style={{ backgroundColor: "#f1f5f9", textAlign: "left" }}>
                    <th style={{ padding: "0.625rem 1rem" }}>Date</th>
                    <th style={{ padding: "0.625rem 1rem" }}>Code</th>
                    <th style={{ padding: "0.625rem 1rem" }}>Staff</th>
                    <th style={{ padding: "0.625rem 1rem" }}>Shift</th>
                    <th style={{ padding: "0.625rem 1rem" }}>Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAssignments.map((item, idx) => (
                    <tr
                      key={`${item.date}-${item.staff_id}-${idx}`}
                      style={{ borderTop: "1px solid var(--color-border)" }}
                    >
                      <td style={{ padding: "0.625rem 1rem", fontFamily: "monospace" }}>{item.date}</td>
                      <td style={{ padding: "0.625rem 1rem" }}>{item.employee_code}</td>
                      <td style={{ padding: "0.625rem 1rem", fontWeight: 600 }}>{item.staff_name}</td>
                      <td style={{ padding: "0.625rem 1rem" }}>{item.shift_name}</td>
                      <td style={{ padding: "0.625rem 1rem" }}>{formatHours(item.net_minutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </div>
  );
}