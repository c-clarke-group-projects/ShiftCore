import { type FormEvent, useEffect, useState } from "react";
import apiClient from "../api/client";
import type { CoverageRequirement, ShiftType } from "../types";

export default function ShiftCoveragePage() {
  const [shiftTypes, setShiftTypes] = useState<ShiftType[]>([]);
  const [coverages, setCoverages] = useState<CoverageRequirement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Shift Type Form State
  const [name, setName] = useState("");
  const [startTime, setStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("17:00");
  const [breakMinutes, setBreakMinutes] = useState(60);
  const [isNight, setIsNight] = useState(false);

  // Coverage Requirement Form State
  const [selectedShiftId, setSelectedShiftId] = useState<number | "">("");
  const [requiredStaff, setRequiredStaff] = useState(2);

  const fetchData = async () => {
    setLoading(true);
    setError("");
    try {
      const [shiftsRes, covRes] = await Promise.all([
        apiClient.get("/shift-types"),
        apiClient.get("/coverage-requirements"),
      ]);
      setShiftTypes(shiftsRes.data);
      setCoverages(covRes.data);
    } catch {
      setError("Could not load shift types or coverage rules. Ensure backend API is running.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateShiftType = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    try {
      await apiClient.post("/shift-types", {
        name: name.trim(),
        start_time: startTime,
        end_time: endTime,
        break_minutes: Number(breakMinutes),
        is_night: isNight,
      });
      setName("");
      setStartTime("08:00");
      setEndTime("17:00");
      setBreakMinutes(60);
      setIsNight(false);
      setSuccessMsg("Shift type created.");
      await fetchData();
    } catch {
      setError("Failed to create shift type. Check for duplicate shift name or invalid times.");
    }
  };

  const handleCreateCoverage = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedShiftId) return;
    setError("");
    setSuccessMsg("");
    try {
      await apiClient.post("/coverage-requirements", {
        shift_type_id: Number(selectedShiftId),
        required_staff: Number(requiredStaff),
      });
      setSelectedShiftId("");
      setRequiredStaff(2);
      setSuccessMsg("Coverage requirement added.");
      await fetchData();
    } catch {
      setError("Failed to add coverage requirement (may already exist for this shift type).");
    }
  };

  const shiftNameMap = new Map(shiftTypes.map((st) => [st.id, st.name]));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {error && (
        <div
          style={{
            padding: "0.75rem 1rem",
            borderRadius: "0.5rem",
            backgroundColor: "var(--color-danger-bg)",
            color: "var(--color-danger-text)",
            fontSize: "0.875rem",
          }}
        >
          {error}
        </div>
      )}

      {successMsg && (
        <div
          style={{
            padding: "0.75rem 1rem",
            borderRadius: "0.5rem",
            backgroundColor: "var(--color-success-bg)",
            color: "var(--color-success-text)",
            fontSize: "0.875rem",
          }}
        >
          {successMsg}
        </div>
      )}

      {/* Forms Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "1.5rem" }}>
        {/* Create Shift Type Form */}
        <section
          style={{
            backgroundColor: "var(--color-bg-surface)",
            border: "1px solid var(--color-border)",
            borderRadius: "0.75rem",
            padding: "1.5rem",
          }}
        >
          <h2 style={{ fontSize: "1.125rem", fontWeight: 600, marginBottom: "1rem" }}>
            Define Shift Type
          </h2>
          <form onSubmit={handleCreateShiftType} style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 500, marginBottom: "0.25rem" }}>
                Shift Name
              </label>
              <input
                required
                placeholder="Morning Shift / Night Duty"
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0.5rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", marginBottom: "0.25rem" }}>Start Time</label>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", marginBottom: "0.25rem" }}>End Time</label>
                <input
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", marginBottom: "0.25rem" }}>Break (min)</label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={breakMinutes}
                  onChange={(e) => setBreakMinutes(Number(e.target.value))}
                  style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
                />
              </div>
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.875rem", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={isNight}
                onChange={(e) => setIsNight(e.target.checked)}
              />
              Overnight / Night Shift (applies Sri Lankan night-work compliance rules)
            </label>

            <button
              type="submit"
              style={{
                padding: "0.5625rem 1rem",
                borderRadius: "0.375rem",
                border: "none",
                backgroundColor: "var(--color-primary)",
                color: "#ffffff",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              + Create Shift Type
            </button>
          </form>
        </section>

        {/* Coverage Requirement Form */}
        <section
          style={{
            backgroundColor: "var(--color-bg-surface)",
            border: "1px solid var(--color-border)",
            borderRadius: "0.75rem",
            padding: "1.5rem",
          }}
        >
          <h2 style={{ fontSize: "1.125rem", fontWeight: 600, marginBottom: "1rem" }}>
            Minimum Headcount Coverage
          </h2>
          <form onSubmit={handleCreateCoverage} style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 500, marginBottom: "0.25rem" }}>
                Shift Type
              </label>
              <select
                required
                value={selectedShiftId}
                onChange={(e) => setSelectedShiftId(e.target.value ? Number(e.target.value) : "")}
                style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
              >
                <option value="">Select shift type...</option>
                {shiftTypes.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} ({st.start_time} – {st.end_time})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 500, marginBottom: "0.25rem" }}>
                Required Staff Count (HC-2)
              </label>
              <input
                type="number"
                min={1}
                max={200}
                required
                value={requiredStaff}
                onChange={(e) => setRequiredStaff(Number(e.target.value))}
                style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
              />
            </div>

            <button
              type="submit"
              style={{
                marginTop: "auto",
                padding: "0.5625rem 1rem",
                borderRadius: "0.375rem",
                border: "none",
                backgroundColor: "var(--color-secondary)",
                color: "#ffffff",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Save Coverage Requirement
            </button>
          </form>
        </section>
      </div>

      {/* Tables Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "1.5rem" }}>
        {/* Configured Shift Types Table */}
        <section
          style={{
            backgroundColor: "var(--color-bg-surface)",
            border: "1px solid var(--color-border)",
            borderRadius: "0.75rem",
            overflow: "hidden",
          }}
        >
          <div style={{ padding: "1rem 1.5rem", borderBottom: "1px solid var(--color-border)" }}>
            <h2 style={{ fontSize: "1.0625rem", fontWeight: 600 }}>Configured Shifts ({shiftTypes.length})</h2>
          </div>
          {loading ? (
            <div style={{ padding: "1.5rem", color: "var(--color-text-muted)" }}>Loading shifts...</div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
              <thead>
                <tr style={{ backgroundColor: "#f1f5f9", textAlign: "left" }}>
                  <th style={{ padding: "0.625rem 1rem" }}>Name</th>
                  <th style={{ padding: "0.625rem 1rem" }}>Hours</th>
                  <th style={{ padding: "0.625rem 1rem" }}>Break</th>
                  <th style={{ padding: "0.625rem 1rem" }}>Type</th>
                </tr>
              </thead>
              <tbody>
                {shiftTypes.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ padding: "1.25rem", color: "var(--color-text-muted)", textAlign: "center" }}>
                      No shift types configured yet.
                    </td>
                  </tr>
                ) : (
                  shiftTypes.map((st) => (
                    <tr key={st.id} style={{ borderTop: "1px solid var(--color-border)" }}>
                      <td style={{ padding: "0.625rem 1rem", fontWeight: 500 }}>{st.name}</td>
                      <td style={{ padding: "0.625rem 1rem", fontFamily: "monospace" }}>
                        {st.start_time}–{st.end_time}
                      </td>
                      <td style={{ padding: "0.625rem 1rem" }}>{st.break_minutes}m</td>
                      <td style={{ padding: "0.625rem 1rem" }}>
                        <span
                          style={{
                            backgroundColor: st.is_night ? "#e2e8f0" : "#ccfbf1",
                            color: st.is_night ? "#1e293b" : "#115e59",
                            padding: "0.15rem 0.5rem",
                            borderRadius: "999px",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                          }}
                        >
                          {st.is_night ? "Night" : "Day"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </section>

        {/* Coverage Rules Table */}
        <section
          style={{
            backgroundColor: "var(--color-bg-surface)",
            border: "1px solid var(--color-border)",
            borderRadius: "0.75rem",
            overflow: "hidden",
          }}
        >
          <div style={{ padding: "1rem 1.5rem", borderBottom: "1px solid var(--color-border)" }}>
            <h2 style={{ fontSize: "1.0625rem", fontWeight: 600 }}>Coverage Rules ({coverages.length})</h2>
          </div>
          {loading ? (
            <div style={{ padding: "1.5rem", color: "var(--color-text-muted)" }}>Loading rules...</div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
              <thead>
                <tr style={{ backgroundColor: "#f1f5f9", textAlign: "left" }}>
                  <th style={{ padding: "0.625rem 1rem" }}>Shift Type</th>
                  <th style={{ padding: "0.625rem 1rem" }}>Min Staff Required</th>
                </tr>
              </thead>
              <tbody>
                {coverages.length === 0 ? (
                  <tr>
                    <td colSpan={2} style={{ padding: "1.25rem", color: "var(--color-text-muted)", textAlign: "center" }}>
                      No coverage rules added yet.
                    </td>
                  </tr>
                ) : (
                  coverages.map((cov) => (
                    <tr key={cov.id} style={{ borderTop: "1px solid var(--color-border)" }}>
                      <td style={{ padding: "0.625rem 1rem", fontWeight: 500 }}>
                        {shiftNameMap.get(cov.shift_type_id) || `Shift #${cov.shift_type_id}`}
                      </td>
                      <td style={{ padding: "0.625rem 1rem", fontWeight: 600 }}>
                        {cov.required_staff} staff
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}