import { type FormEvent, useEffect, useMemo, useState } from "react";
import apiClient from "../api/client";
import type { CoverageRequirement, ShiftType } from "../types";

interface SkillRequirementItem {
  id: number;
  coverage_requirement_id: number;
  skill_name: string;
  required_count: number;
}

interface ComplianceCheckResult {
  compliant: boolean;
  rule_pack_version: string;
  regime: string;
  violations: string[];
}

type StatutoryRegime = "shop_and_office" | "factories_ordinance";

const SHIFT_PRESETS = [
  { label: "Morning (08:00–17:00)", name: "Morning Shift", start: "08:00", end: "17:00", breakMins: 60, isNight: false },
  { label: "Evening (14:00–22:00)", name: "Evening Shift", start: "14:00", end: "22:00", breakMins: 45, isNight: false },
  { label: "Night Duty (22:00–06:00)", name: "Night Duty", start: "22:00", end: "06:00", breakMins: 45, isNight: true },
  { label: "Factory A (06:00–14:30)", name: "Factory Shift A", start: "06:00", end: "14:30", breakMins: 30, isNight: false },
];

function computeGrossMinutes(startTime: string, endTime: string): number {
  const [sh, sm] = startTime.split(":").map(Number);
  const [eh, em] = endTime.split(":").map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 0;
  const start = sh * 60 + sm;
  let end = eh * 60 + em;
  if (end <= start) end += 24 * 60;
  return end - start;
}

function formatHours(minutes: number): string {
  const hrs = Math.floor(Math.max(0, minutes) / 60);
  const mins = Math.max(0, minutes) % 60;
  return mins === 0 ? `${hrs}h` : `${hrs}h ${mins}m`;
}

export default function ShiftCoveragePage() {
  const [shiftTypes, setShiftTypes] = useState<ShiftType[]>([]);
  const [coverages, setCoverages] = useState<CoverageRequirement[]>([]);
  const [skillsByCoverage, setSkillsByCoverage] = useState<Record<number, SkillRequirementItem[]>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Statutory Regime & Filter State
  const [regime, setRegime] = useState<StatutoryRegime>("shop_and_office");
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "day" | "night">("all");

  // Shift Type Form State (Create / Edit)
  const [editingShiftId, setEditingShiftId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [startTime, setStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("17:00");
  const [breakMinutes, setBreakMinutes] = useState(60);
  const [isNight, setIsNight] = useState(false);

  // Coverage Requirement Form State
  const [selectedShiftId, setSelectedShiftId] = useState<number | "">("");
  const [requiredStaff, setRequiredStaff] = useState(2);

  // Inline Skill Requirement Form State
  const [skillCoverageId, setSkillCoverageId] = useState<number | "">("");
  const [skillName, setSkillName] = useState("");
  const [skillCount, setSkillCount] = useState(1);

  const fetchData = async () => {
    setLoading(true);
    setError("");
    try {
      const [shiftsRes, covRes] = await Promise.all([
        apiClient.get("/shift-types"),
        apiClient.get("/coverage-requirements"),
      ]);
      const loadedShifts: ShiftType[] = shiftsRes.data;
      const loadedCoverages: CoverageRequirement[] = covRes.data;
      setShiftTypes(loadedShifts);
      setCoverages(loadedCoverages);

      const skillEntries = await Promise.all(
        loadedCoverages.map(async (cov) => {
          try {
            const res = await apiClient.get(`/coverage-requirements/${cov.id}/skills`);
            return [cov.id, res.data as SkillRequirementItem[]] as const;
          } catch {
            return [cov.id, [] as SkillRequirementItem[]] as const;
          }
        })
      );
      setSkillsByCoverage(Object.fromEntries(skillEntries));
    } catch {
      setError("Could not load shift types or coverage rules. Ensure backend API is running.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Real-time local statutory preview
  const livePreview = useMemo(() => {
    const gross = computeGrossMinutes(startTime, endTime);
    const net = gross - Number(breakMinutes || 0);
    const localIssues: string[] = [];

    if (gross <= 0) localIssues.push("End time must differ from start time.");
    if (net <= 0) localIssues.push("Net work duration must exceed 0 minutes.");
    if (net > 480) localIssues.push(`SL-HC-01: Net work (${formatHours(net)}) exceeds 8h statutory daily cap.`);
    if (gross > 720) localIssues.push(`SL-HC-01: Gross spread-over (${formatHours(gross)}) exceeds 12h limit.`);
    if (gross > 240 && Number(breakMinutes) < 30) {
      localIssues.push("SL-HC-05: Shifts over 4h require at least 30m uninterrupted meal break.");
    }

    return {
      gross,
      net,
      compliant: localIssues.length === 0,
      issues: localIssues,
    };
  }, [startTime, endTime, breakMinutes]);

  const resetShiftForm = () => {
    setEditingShiftId(null);
    setName("");
    setStartTime("08:00");
    setEndTime("17:00");
    setBreakMinutes(60);
    setIsNight(false);
  };

  const applyPreset = (preset: (typeof SHIFT_PRESETS)[number]) => {
    setEditingShiftId(null);
    setName(preset.name);
    setStartTime(preset.start);
    setEndTime(preset.end);
    setBreakMinutes(preset.breakMins);
    setIsNight(preset.isNight);
    setError("");
  };

  const startEditShift = (shift: ShiftType) => {
    setEditingShiftId(shift.id);
    setName(shift.name);
    setStartTime(shift.start_time.slice(0, 5));
    setEndTime(shift.end_time.slice(0, 5));
    setBreakMinutes(shift.break_minutes);
    setIsNight(shift.is_night);
    setError("");
    setSuccessMsg("");
  };

  const handleSaveShiftType = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    setSubmitting(true);

    try {
      // Run backend SL-2026-v1 compliance verification first
      const complianceRes = await apiClient.post<ComplianceCheckResult>("/compliance/validate-shift", {
        gross_shift_minutes: livePreview.gross,
        break_minutes: Number(breakMinutes),
        is_night: isNight,
        night_work_consent: true,
        regime,
      });

      if (!complianceRes.data.compliant) {
        setError(
          `Sri Lankan Labour Law (${complianceRes.data.rule_pack_version}): ${complianceRes.data.violations.join(" ")}`
        );
        setSubmitting(false);
        return;
      }

      const payload = {
        name: name.trim(),
        start_time: startTime,
        end_time: endTime,
        break_minutes: Number(breakMinutes),
        is_night: isNight,
      };

      if (editingShiftId !== null) {
        await apiClient.patch(`/shift-types/${editingShiftId}`, payload);
        setSuccessMsg(`Shift type "${payload.name}" updated.`);
      } else {
        await apiClient.post("/shift-types", payload);
        setSuccessMsg(`Shift type "${payload.name}" created under SL-2026-v1.`);
      }

      resetShiftForm();
      await fetchData();
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(
        typeof detail === "string"
          ? detail
          : "Failed to save shift type. Check for duplicate name or statutory constraints."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteShift = async (shift: ShiftType) => {
    setError("");
    setSuccessMsg("");
    try {
      await apiClient.delete(`/shift-types/${shift.id}`);
      if (editingShiftId === shift.id) resetShiftForm();
      setSuccessMsg(`Deleted shift type "${shift.name}".`);
      await fetchData();
    } catch {
      setError(`Could not delete "${shift.name}". Remove dependent coverage rules first.`);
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

  const handleUpdateCoverageCount = async (cov: CoverageRequirement, delta: number) => {
    const nextCount = cov.required_staff + delta;
    if (nextCount < 1) return;
    setError("");
    try {
      await apiClient.patch(`/coverage-requirements/${cov.id}`, {
        required_staff: nextCount,
      });
      await fetchData();
    } catch {
      setError("Failed to update headcount requirement.");
    }
  };

  const handleDeleteCoverage = async (covId: number) => {
    setError("");
    setSuccessMsg("");
    try {
      await apiClient.delete(`/coverage-requirements/${covId}`);
      setSuccessMsg("Coverage requirement removed.");
      await fetchData();
    } catch {
      setError("Failed to remove coverage requirement.");
    }
  };

  const handleAddSkillRequirement = async (e: FormEvent) => {
    e.preventDefault();
    if (!skillCoverageId || !skillName.trim()) return;
    setError("");
    setSuccessMsg("");
    try {
      await apiClient.post(`/coverage-requirements/${skillCoverageId}/skills`, {
        skill_name: skillName.trim(),
        required_count: Number(skillCount),
      });
      setSkillName("");
      setSkillCount(1);
      setSuccessMsg("Skill coverage rule added.");
      await fetchData();
    } catch {
      setError("Could not add skill requirement (check for duplicate skill on this shift).");
    }
  };

  const handleDeleteSkillRequirement = async (coverageId: number, skillId: number) => {
    setError("");
    try {
      await apiClient.delete(`/coverage-requirements/${coverageId}/skills/${skillId}`);
      await fetchData();
    } catch {
      setError("Failed to remove skill requirement.");
    }
  };

  const shiftMap = useMemo(() => new Map(shiftTypes.map((st) => [st.id, st])), [shiftTypes]);

  const filteredShifts = useMemo(() => {
    return shiftTypes.filter((st) => {
      const matchesQuery = st.name.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesType =
        typeFilter === "all" ||
        (typeFilter === "night" && st.is_night) ||
        (typeFilter === "day" && !st.is_night);
      return matchesQuery && matchesType;
    });
  }, [shiftTypes, searchQuery, typeFilter]);

  const kpis = useMemo(() => {
    const nightCount = shiftTypes.filter((s) => s.is_night).length;
    const totalHeadcount = coverages.reduce((acc, c) => acc + c.required_staff, 0);
    const totalSkillRules = Object.values(skillsByCoverage).reduce((acc, list) => acc + list.length, 0);
    return {
      totalShifts: shiftTypes.length,
      nightCount,
      totalHeadcount,
      totalSkillRules,
    };
  }, [shiftTypes, coverages, skillsByCoverage]);

  const unconfiguredShifts = useMemo(() => {
    const coveredIds = new Set(coverages.map((c) => c.shift_type_id));
    return shiftTypes.filter((st) => !coveredIds.has(st.id));
  }, [shiftTypes, coverages]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* Statutory Regime & KPI Header */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1rem",
          backgroundColor: "var(--color-bg-surface)",
          border: "1px solid var(--color-border)",
          borderRadius: "0.75rem",
          padding: "1rem 1.25rem",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span style={{ fontWeight: 700, fontSize: "1rem" }}>Sri Lankan Statutory Compliance Engine</span>
            <span
              style={{
                backgroundColor: "#dcfce7",
                color: "#166534",
                padding: "0.15rem 0.6rem",
                borderRadius: "999px",
                fontSize: "0.75rem",
                fontWeight: 700,
              }}
            >
              SL-2026-v1 Active
            </span>
          </div>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", marginTop: "0.2rem" }}>
            Enforces 8h daily regular cap (SL-HC-01), mandatory meal breaks (SL-HC-05), and night-work rules (SL-HC-07).
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>Statutory Regime:</label>
          <select
            value={regime}
            onChange={(e) => setRegime(e.target.value as StatutoryRegime)}
            style={{
              padding: "0.45rem 0.75rem",
              borderRadius: "0.375rem",
              border: "1px solid var(--color-border)",
              fontSize: "0.8125rem",
              fontWeight: 600,
            }}
          >
            <option value="shop_and_office">Shop & Office Act (45h/wk)</option>
            <option value="factories_ordinance">Factories Ordinance (48h/wk)</option>
          </select>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "1rem" }}>
        {[
          { label: "Shift Templates", value: kpis.totalShifts, accent: "#0f766e" },
          { label: "Night Shifts (22:00–05:00)", value: kpis.nightCount, accent: "#4338ca" },
          { label: "Total Min Headcount (HC-2)", value: kpis.totalHeadcount, accent: "#0369a1" },
          { label: "Skill Coverage Rules (HC-3)", value: kpis.totalSkillRules, accent: "#6d28d9" },
        ].map((card) => (
          <div
            key={card.label}
            style={{
              backgroundColor: "var(--color-bg-surface)",
              border: "1px solid var(--color-border)",
              borderRadius: "0.75rem",
              padding: "1rem 1.25rem",
            }}
          >
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", fontWeight: 500 }}>{card.label}</div>
            <div style={{ fontSize: "1.5rem", fontWeight: 700, color: card.accent, marginTop: "0.25rem" }}>
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {error && (
        <div
          style={{
            padding: "0.75rem 1rem",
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

      {successMsg && (
        <div
          style={{
            padding: "0.75rem 1rem",
            borderRadius: "0.5rem",
            backgroundColor: "var(--color-success-bg)",
            color: "var(--color-success-text)",
            fontSize: "0.875rem",
            fontWeight: 500,
          }}
        >
          {successMsg}
        </div>
      )}

      {/* Forms Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: "1.5rem" }}>
        {/* Create / Edit Shift Type Form */}
        <section
          style={{
            backgroundColor: "var(--color-bg-surface)",
            border: "1px solid var(--color-border)",
            borderRadius: "0.75rem",
            padding: "1.5rem",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
            <h2 style={{ fontSize: "1.125rem", fontWeight: 600 }}>
              {editingShiftId ? "Edit Shift Type" : "Define Shift Type"}
            </h2>
            {editingShiftId && (
              <button
                type="button"
                onClick={resetShiftForm}
                style={{
                  fontSize: "0.75rem",
                  padding: "0.25rem 0.5rem",
                  borderRadius: "0.375rem",
                  border: "1px solid var(--color-border)",
                  background: "transparent",
                  cursor: "pointer",
                }}
              >
                Cancel Edit
              </button>
            )}
          </div>

          {/* Quick Presets */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.375rem", marginBottom: "1rem" }}>
            {SHIFT_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset)}
                style={{
                  fontSize: "0.7rem",
                  padding: "0.25rem 0.55rem",
                  borderRadius: "999px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "#f8fafc",
                  cursor: "pointer",
                  fontWeight: 500,
                }}
              >
                + {preset.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSaveShiftType} style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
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

            {/* Live Duration & Statutory Preview Box */}
            <div
              style={{
                padding: "0.625rem 0.75rem",
                borderRadius: "0.5rem",
                backgroundColor: livePreview.compliant ? "#f0fdf4" : "#fef2f2",
                border: `1px solid ${livePreview.compliant ? "#bbf7d0" : "#fecaca"}`,
                fontSize: "0.75rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600 }}>
                <span>
                  Gross: {formatHours(livePreview.gross)} | Net Work: {formatHours(livePreview.net)}
                </span>
                <span style={{ color: livePreview.compliant ? "#15803d" : "#b91c1c" }}>
                  {livePreview.compliant ? "SL-2026-v1 Compliant" : "Statutory Violation"}
                </span>
              </div>
              {livePreview.issues.length > 0 && (
                <ul style={{ margin: "0.35rem 0 0 1rem", padding: 0, color: "#b91c1c" }}>
                  {livePreview.issues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              )}
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.875rem", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={isNight}
                onChange={(e) => setIsNight(e.target.checked)}
              />
              Overnight / Night Shift (applies SL-HC-07 written consent & monthly night cap)
            </label>

            <button
              type="submit"
              disabled={submitting || !livePreview.compliant}
              style={{
                padding: "0.5625rem 1rem",
                borderRadius: "0.375rem",
                border: "none",
                backgroundColor: livePreview.compliant ? "var(--color-primary)" : "#94a3b8",
                color: "#ffffff",
                fontWeight: 600,
                cursor: livePreview.compliant ? "pointer" : "not-allowed",
              }}
            >
              {submitting
                ? "Validating & Saving..."
                : editingShiftId
                ? "Update Shift Type"
                : "+ Create Shift Type"}
            </button>
          </form>
        </section>

        {/* Coverage & Skill Requirements Column */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
          {/* Minimum Headcount Coverage Form */}
          <section
            style={{
              backgroundColor: "var(--color-bg-surface)",
              border: "1px solid var(--color-border)",
              borderRadius: "0.75rem",
              padding: "1.5rem",
            }}
          >
            <h2 style={{ fontSize: "1.125rem", fontWeight: 600, marginBottom: "1rem" }}>
              Minimum Headcount Coverage (HC-2)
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
                  {(unconfiguredShifts.length > 0 ? unconfiguredShifts : shiftTypes).map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name} ({st.start_time.slice(0, 5)} – {st.end_time.slice(0, 5)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 500, marginBottom: "0.25rem" }}>
                  Required Staff Count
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

          {/* Skill Coverage Requirement Form (HC-3) */}
          <section
            style={{
              backgroundColor: "var(--color-bg-surface)",
              border: "1px solid var(--color-border)",
              borderRadius: "0.75rem",
              padding: "1.5rem",
            }}
          >
            <h2 style={{ fontSize: "1.0625rem", fontWeight: 600, marginBottom: "0.75rem" }}>
              Skill-Specific Coverage (HC-3)
            </h2>
            <form onSubmit={handleAddSkillRequirement} style={{ display: "flex", flexDirection: "column", gap: "0.625rem" }}>
              <select
                required
                value={skillCoverageId}
                onChange={(e) => setSkillCoverageId(e.target.value ? Number(e.target.value) : "")}
                style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
              >
                <option value="">Select coverage rule...</option>
                {coverages.map((cov) => {
                  const st = shiftMap.get(cov.shift_type_id);
                  return (
                    <option key={cov.id} value={cov.id}>
                      {st ? st.name : `Shift #${cov.shift_type_id}`} (Min {cov.required_staff} staff)
                    </option>
                  );
                })}
              </select>

              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: "0.5rem" }}>
                <input
                  required
                  placeholder="Skill (e.g., First Aid, Forklift, Cashier)"
                  value={skillName}
                  onChange={(e) => setSkillName(e.target.value)}
                  style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
                />
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={skillCount}
                  onChange={(e) => setSkillCount(Number(e.target.value))}
                  style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
                />
              </div>

              <button
                type="submit"
                disabled={coverages.length === 0}
                style={{
                  padding: "0.5rem 0.875rem",
                  borderRadius: "0.375rem",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "#f8fafc",
                  fontWeight: 600,
                  cursor: coverages.length === 0 ? "not-allowed" : "pointer",
                }}
              >
                + Attach Skill Requirement
              </button>
            </form>
          </section>
        </div>
      </div>

      {/* Tables Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: "1.5rem" }}>
        {/* Configured Shift Types Table */}
        <section
          style={{
            backgroundColor: "var(--color-bg-surface)",
            border: "1px solid var(--color-border)",
            borderRadius: "0.75rem",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              padding: "1rem 1.25rem",
              borderBottom: "1px solid var(--color-border)",
              display: "flex",
              flexWrap: "wrap",
              gap: "0.5rem",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <h2 style={{ fontSize: "1.0625rem", fontWeight: 600 }}>
              Configured Shifts ({filteredShifts.length})
            </h2>
            <div style={{ display: "flex", gap: "0.375rem" }}>
              <input
                placeholder="Search shift..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  padding: "0.3rem 0.5rem",
                  borderRadius: "0.375rem",
                  border: "1px solid var(--color-border)",
                  fontSize: "0.75rem",
                }}
              />
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as "all" | "day" | "night")}
                style={{
                  padding: "0.3rem 0.5rem",
                  borderRadius: "0.375rem",
                  border: "1px solid var(--color-border)",
                  fontSize: "0.75rem",
                }}
              >
                <option value="all">All</option>
                <option value="day">Day</option>
                <option value="night">Night</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div style={{ padding: "1.5rem", color: "var(--color-text-muted)" }}>Loading shifts...</div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
              <thead>
                <tr style={{ backgroundColor: "#f1f5f9", textAlign: "left" }}>
                  <th style={{ padding: "0.625rem 0.875rem" }}>Name</th>
                  <th style={{ padding: "0.625rem 0.875rem" }}>Window</th>
                  <th style={{ padding: "0.625rem 0.875rem" }}>Net / Break</th>
                  <th style={{ padding: "0.625rem 0.875rem" }}>Type</th>
                  <th style={{ padding: "0.625rem 0.875rem", textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredShifts.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: "1.25rem", color: "var(--color-text-muted)", textAlign: "center" }}>
                      No matching shift types found.
                    </td>
                  </tr>
                ) : (
                  filteredShifts.map((st) => {
                    const gross = computeGrossMinutes(st.start_time, st.end_time);
                    const net = gross - st.break_minutes;
                    return (
                      <tr key={st.id} style={{ borderTop: "1px solid var(--color-border)" }}>
                        <td style={{ padding: "0.625rem 0.875rem", fontWeight: 600 }}>{st.name}</td>
                        <td style={{ padding: "0.625rem 0.875rem", fontFamily: "monospace", fontSize: "0.8125rem" }}>
                          {st.start_time.slice(0, 5)}–{st.end_time.slice(0, 5)}
                        </td>
                        <td style={{ padding: "0.625rem 0.875rem", fontSize: "0.8125rem" }}>
                          {formatHours(net)} <span style={{ color: "var(--color-text-muted)" }}>({st.break_minutes}m)</span>
                        </td>
                        <td style={{ padding: "0.625rem 0.875rem" }}>
                          <span
                            style={{
                              backgroundColor: st.is_night ? "#e0e7ff" : "#ccfbf1",
                              color: st.is_night ? "#3730a3" : "#115e59",
                              padding: "0.15rem 0.5rem",
                              borderRadius: "999px",
                              fontSize: "0.75rem",
                              fontWeight: 600,
                            }}
                          >
                            {st.is_night ? "Night" : "Day"}
                          </span>
                        </td>
                        <td style={{ padding: "0.625rem 0.875rem", textAlign: "right", whiteSpace: "nowrap" }}>
                          <button
                            type="button"
                            onClick={() => startEditShift(st)}
                            style={{
                              marginRight: "0.35rem",
                              padding: "0.2rem 0.45rem",
                              fontSize: "0.75rem",
                              borderRadius: "0.25rem",
                              border: "1px solid var(--color-border)",
                              background: "transparent",
                              cursor: "pointer",
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteShift(st)}
                            style={{
                              padding: "0.2rem 0.45rem",
                              fontSize: "0.75rem",
                              borderRadius: "0.25rem",
                              border: "1px solid #fecaca",
                              color: "#b91c1c",
                              background: "#fef2f2",
                              cursor: "pointer",
                            }}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </section>

        {/* Coverage & Skill Rules Table */}
        <section
          style={{
            backgroundColor: "var(--color-bg-surface)",
            border: "1px solid var(--color-border)",
            borderRadius: "0.75rem",
            overflow: "hidden",
          }}
        >
          <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid var(--color-border)" }}>
            <h2 style={{ fontSize: "1.0625rem", fontWeight: 600 }}>
              Coverage & Skill Rules ({coverages.length})
            </h2>
          </div>

          {loading ? (
            <div style={{ padding: "1.5rem", color: "var(--color-text-muted)" }}>Loading rules...</div>
          ) : coverages.length === 0 ? (
            <div style={{ padding: "1.5rem", color: "var(--color-text-muted)", textAlign: "center" }}>
              No coverage rules added yet.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {coverages.map((cov) => {
                const st = shiftMap.get(cov.shift_type_id);
                const skills = skillsByCoverage[cov.id] || [];
                return (
                  <div
                    key={cov.id}
                    style={{
                      padding: "0.875rem 1.25rem",
                      borderTop: "1px solid var(--color-border)",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.5rem",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div>
                        <span style={{ fontWeight: 600 }}>
                          {st ? st.name : `Shift #${cov.shift_type_id}`}
                        </span>
                        {st && (
                          <span style={{ marginLeft: "0.5rem", fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                            ({st.start_time.slice(0, 5)}–{st.end_time.slice(0, 5)})
                          </span>
                        )}
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                        <button
                          type="button"
                          onClick={() => handleUpdateCoverageCount(cov, -1)}
                          disabled={cov.required_staff <= 1}
                          style={{
                            width: "1.5rem",
                            height: "1.5rem",
                            borderRadius: "0.25rem",
                            border: "1px solid var(--color-border)",
                            cursor: cov.required_staff <= 1 ? "not-allowed" : "pointer",
                          }}
                        >
                          −
                        </button>
                        <span style={{ fontWeight: 700, minWidth: "4.5rem", textAlign: "center", fontSize: "0.8125rem" }}>
                          {cov.required_staff} staff
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUpdateCoverageCount(cov, 1)}
                          style={{
                            width: "1.5rem",
                            height: "1.5rem",
                            borderRadius: "0.25rem",
                            border: "1px solid var(--color-border)",
                            cursor: "pointer",
                          }}
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCoverage(cov.id)}
                          style={{
                            marginLeft: "0.4rem",
                            padding: "0.2rem 0.45rem",
                            fontSize: "0.75rem",
                            borderRadius: "0.25rem",
                            border: "1px solid #fecaca",
                            color: "#b91c1c",
                            background: "#fef2f2",
                            cursor: "pointer",
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>

                    {/* Attached Skill Chips */}
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.375rem", alignItems: "center" }}>
                      {skills.length === 0 ? (
                        <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                          No specific skill quotas attached
                        </span>
                      ) : (
                        skills.map((sk) => (
                          <span
                            key={sk.id}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "0.35rem",
                              backgroundColor: "#f3e8ff",
                              color: "#6b21a8",
                              padding: "0.15rem 0.5rem",
                              borderRadius: "999px",
                              fontSize: "0.75rem",
                              fontWeight: 600,
                            }}
                          >
                            {sk.skill_name}: {sk.required_count}
                            <button
                              type="button"
                              onClick={() => handleDeleteSkillRequirement(cov.id, sk.id)}
                              title="Remove skill requirement"
                              style={{
                                border: "none",
                                background: "transparent",
                                color: "#6b21a8",
                                fontWeight: 700,
                                cursor: "pointer",
                                padding: 0,
                              }}
                            >
                              ×
                            </button>
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}