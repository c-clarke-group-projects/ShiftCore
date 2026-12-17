import { type FormEvent, useEffect, useMemo, useState } from "react";
import apiClient from "../api/client";
import { useAuth } from "../context/AuthContext";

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
  is_locked?: boolean;
  diff_status?: "UNCHANGED" | "REASSIGNED" | "ADDED";
}

interface DiagnosticItem {
  rule_code: string;
  severity: "ERROR" | "WARNING";
  affected_date?: string | null;
  shift_name?: string | null;
  deficit_count: number;
  summary: string;
  suggested_action: string;
}

interface FairnessMetrics {
  overall_score: number;
  night_min: number;
  night_max: number;
  weekend_min: number;
  weekend_max: number;
  overtime_min_minutes: number;
  overtime_max_minutes: number;
  preference_match_rate: number;
}

interface RosterGenerateResponse {
  status: "OPTIMAL" | "FEASIBLE" | "INFEASIBLE";
  rule_pack_version: string;
  regime: StatutoryRegime;
  total_assignments: number;
  assignments: AssignmentItem[];
  fairness?: FairnessMetrics | null;
  diagnostics: string[];
  structured_diagnostics?: DiagnosticItem[];
}

interface RosterRepairResponse {
  status: "OPTIMAL" | "FEASIBLE" | "INFEASIBLE";
  rule_pack_version: string;
  regime: StatutoryRegime;
  total_assignments: number;
  unchanged_count: number;
  changed_count: number;
  removed_assignments: AssignmentItem[];
  assignments: AssignmentItem[];
  diagnostics: string[];
  structured_diagnostics?: DiagnosticItem[];
}

interface ManualOverrideResponse {
  rule_pack_version: string;
  regime: StatutoryRegime;
  is_compliant: boolean;
  total_assignments: number;
  assignments: AssignmentItem[];
  applied_override: AssignmentItem | null;
  warnings: string[];
}

interface ShiftTypeOption {
  id: number;
  name: string;
}

interface IndependentValidationResponse {
  valid: boolean;
  rule_pack_version: string;
  regime: string;
  checked_assignments: number;
  violation_count: number;
  findings: { rule_code: string; severity: string; message: string }[];
}

interface CostEstimateResponse {
  currency: string;
  total_regular_hours: number;
  total_overtime_hours: number;
  total_weekly_holiday_hours: number;
  total_poya_holiday_hours: number;
  grand_total_lkr: number;
}

interface RosterVersionSummary {
  id: number;
  roster_id: number;
  roster_name: string;
  start_date: string;
  num_days: number;
  regime: string;
  version_number: number;
  solver_status: string;
  fairness_score: number | null;
  notes: string | null;
  is_published: boolean;
  published_by: string | null;
  published_at: string | null;
  assignment_count: number;
  created_at: string;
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
  const { user } = useAuth();
  const [startDate, setStartDate] = useState<string>(getNextMondayISO);
  const [numDays, setNumDays] = useState<number>(7);
  const [regime, setRegime] = useState<StatutoryRegime>("shop_and_office");
  const [viewMode, setViewMode] = useState<"matrix" | "list">("matrix");
  const [shiftFilter, setShiftFilter] = useState<string>("ALL");

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [roster, setRoster] = useState<RosterGenerateResponse | null>(null);

  // [SC-209] Version history, Publish workflow & Styled Excel/PDF export
  const [versions, setVersions] = useState<RosterVersionSummary[]>([]);
  const [activeRosterId, setActiveRosterId] = useState<number | null>(null);
  const [activeVersionId, setActiveVersionId] = useState<number | null>(null);
  const [savingVersion, setSavingVersion] = useState(false);

  // [SC-208] Mark Absent & Auto-Repair Modal + Diff Summary
  const [repairModalOpen, setRepairModalOpen] = useState(false);
  const [absentStaffId, setAbsentStaffId] = useState<number>(0);
  const [absentDate, setAbsentDate] = useState<string>("");
  const [repairing, setRepairing] = useState(false);
  const [repairSummary, setRepairSummary] = useState<{
    unchanged: number;
    changed: number;
    removed: AssignmentItem[];
  } | null>(null);

  // [SC-303] Smart Diagnostics Drawer
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);

  // [SC-303] Interactive Shift Lock & Manual Override Modal
  const [shiftTypes, setShiftTypes] = useState<ShiftTypeOption[]>([]);
  const [overrideTarget, setOverrideTarget] = useState<AssignmentItem | null>(null);
  const [overrideShiftId, setOverrideShiftId] = useState<string>("");
  const [overrideLocked, setOverrideLocked] = useState<boolean>(true);
  const [overrideSubmitting, setOverrideSubmitting] = useState(false);
  const [overrideError, setOverrideError] = useState<string>("");
  const [overrideWarnings, setOverrideWarnings] = useState<string[]>([]);

  // [SC-214] Independent Validator & [SC-206] Cost Estimate Diagnostics
  const [auditResult, setAuditResult] = useState<IndependentValidationResponse | null>(null);
  const [costResult, setCostResult] = useState<CostEstimateResponse | null>(null);

  const refreshVersions = async () => {
    try {
      const res = await apiClient.get<RosterVersionSummary[]>("/rosters/versions");
      setVersions(res.data);
    } catch {
      // Ignore if backend has not been initialized yet
    }
  };

  useEffect(() => {
    void refreshVersions();
    apiClient
      .get<ShiftTypeOption[]>("/shift-types")
      .then((res) => setShiftTypes(res.data))
      .catch(() => undefined);
  }, []);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setError("");
    setNotice("");
    setRepairSummary(null);
    setAuditResult(null);
    setCostResult(null);
    setOverrideWarnings([]);
    setActiveRosterId(null);
    setActiveVersionId(null);

    const lockedAssignments = roster
      ? roster.assignments
          .filter((a) => a.is_locked)
          .map((a) => ({
            date: a.date,
            shift_type_id: a.shift_type_id,
            staff_id: a.staff_id,
          }))
      : [];

    try {
      const res = await apiClient.post<RosterGenerateResponse>("/rosters/generate", {
        start_date: startDate,
        num_days: Number(numDays),
        regime,
        time_limit_seconds: 8.0,
        locked_assignments: lockedAssignments,
      });
      setRoster(res.data);
      setShiftFilter("ALL");
      if (res.data.status === "INFEASIBLE") {
        setDiagnosticsOpen(true);
      } else {
        setDiagnosticsOpen(false);
        if (res.data.assignments.length > 0) {
          setAbsentStaffId(res.data.assignments[0].staff_id);
          setAbsentDate(res.data.assignments[0].date);
        }
      }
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

  const openOverrideModal = (item: AssignmentItem) => {
    setOverrideTarget(item);
    setOverrideShiftId(String(item.shift_type_id));
    setOverrideLocked(item.is_locked ?? true);
    setOverrideError("");
  };

  const handleApplyOverride = async (e: FormEvent) => {
    e.preventDefault();
    if (!roster || !overrideTarget) return;
    setOverrideSubmitting(true);
    setOverrideError("");
    setOverrideWarnings([]);
    setNotice("");

    try {
      const res = await apiClient.post<ManualOverrideResponse>(
        "/rosters/assignments/override",
        {
          start_date: startDate,
          num_days: Number(numDays),
          regime,
          assignments: roster.assignments,
          target_date: overrideTarget.date,
          target_staff_id: overrideTarget.staff_id,
          new_shift_type_id: overrideShiftId === "CLEAR" ? null : Number(overrideShiftId),
          is_locked: overrideLocked,
        }
      );

      setRoster({
        ...roster,
        total_assignments: res.data.total_assignments,
        assignments: res.data.assignments,
      });
      setOverrideWarnings(res.data.warnings || []);
      setNotice(
        overrideShiftId === "CLEAR"
          ? `Cleared shift for ${overrideTarget.staff_name} on ${overrideTarget.date}.`
          : `Updated ${overrideTarget.staff_name} on ${overrideTarget.date} (${
              overrideLocked ? "Locked" : "Unlocked"
            }).`
      );
      setOverrideTarget(null);
    } catch (err: unknown) {
      const detail = (
        err as {
          response?: {
            data?: { detail?: string | { message?: string; violations?: string[] } };
          };
        }
      )?.response?.data?.detail;
      if (typeof detail === "object" && detail !== null) {
        const list = detail.violations?.join(" • ") || "";
        setOverrideError(`${detail.message || "Override rejected."} ${list}`.trim());
      } else if (typeof detail === "string") {
        setOverrideError(detail);
      } else {
        setOverrideError("Manual override rejected due to statutory rule violation.");
      }
    } finally {
      setOverrideSubmitting(false);
    }
  };

  const handleSaveVersion = async () => {
    if (!roster || roster.assignments.length === 0) return;
    setSavingVersion(true);
    setError("");
    setNotice("");
    try {
      const res = await apiClient.post<RosterVersionSummary>("/rosters/versions", {
        roster_id: activeRosterId,
        name: `Roster ${startDate} (${regime === "factories_ordinance" ? "Factories" : "Shop & Office"})`,
        start_date: startDate,
        num_days: Number(numDays),
        regime,
        rule_pack_version: roster.rule_pack_version,
        solver_status: roster.status,
        fairness_score: roster.fairness?.overall_score ?? null,
        notes: repairSummary ? "Auto-repaired version" : "Generated schedule snapshot",
        assignments: roster.assignments.map((a) => ({
          date: a.date,
          shift_type_id: a.shift_type_id,
          staff_id: a.staff_id,
          net_minutes: a.net_minutes,
          is_night: a.is_night,
          is_locked: Boolean(a.is_locked),
          diff_status: a.diff_status || "UNCHANGED",
        })),
      });
      setActiveRosterId(res.data.roster_id);
      setActiveVersionId(res.data.id);
      setNotice(`Saved draft Roster Version v${res.data.version_number} (ID #${res.data.id}).`);
      await refreshVersions();
    } catch {
      setError("Could not save roster version snapshot.");
    } finally {
      setSavingVersion(false);
    }
  };

  const handlePublishVersion = async (versionId: number) => {
    setError("");
    setNotice("");
    try {
      const res = await apiClient.post<RosterVersionSummary>(
        `/rosters/versions/${versionId}/publish`,
        {
          published_by: user?.full_name || "Supervisor",
          notes: "Published for operational shift dispatch",
        }
      );
      setActiveVersionId(res.data.id);
      setNotice(`Version v${res.data.version_number} published by ${res.data.published_by}.`);
      await refreshVersions();
    } catch {
      setError(`Failed to publish version #${versionId}.`);
    }
  };

  const handleDownloadExport = async (versionId: number, format: "xlsx" | "pdf") => {
    try {
      const res = await apiClient.get(`/rosters/versions/${versionId}/export/${format}`, {
        responseType: "blob",
      });
      const url = URL.createObjectURL(res.data as Blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `shiftcore-roster-v${versionId}-${startDate}.${format}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError(`Failed to download ${format.toUpperCase()} export.`);
    }
  };

  const handleAutoRepair = async (e: FormEvent) => {
    e.preventDefault();
    if (!roster || !absentStaffId) return;
    setRepairing(true);
    setError("");

    try {
      const res = await apiClient.post<RosterRepairResponse>("/rosters/repair", {
        start_date: startDate,
        num_days: Number(numDays),
        regime,
        time_limit_seconds: 8.0,
        existing_assignments: roster.assignments,
        absences: [
          {
            staff_id: Number(absentStaffId),
            date: absentDate || null,
          },
        ],
      });

      if (res.data.status === "INFEASIBLE") {
        setRoster({
          status: "INFEASIBLE",
          rule_pack_version: res.data.rule_pack_version,
          regime: res.data.regime,
          total_assignments: 0,
          assignments: [],
          diagnostics: res.data.diagnostics,
          structured_diagnostics: res.data.structured_diagnostics,
        });
        setDiagnosticsOpen(true);
      } else {
        setRoster({
          status: res.data.status,
          rule_pack_version: res.data.rule_pack_version,
          regime: res.data.regime,
          total_assignments: res.data.total_assignments,
          assignments: res.data.assignments,
          fairness: roster.fairness,
          diagnostics: res.data.diagnostics,
          structured_diagnostics: res.data.structured_diagnostics,
        });
        setRepairSummary({
          unchanged: res.data.unchanged_count,
          changed: res.data.changed_count,
          removed: res.data.removed_assignments,
        });
      }
      setRepairModalOpen(false);
    } catch {
      setError("Auto-repair failed. Verify backend API is running.");
    } finally {
      setRepairing(false);
    }
  };

  const handleRunAuditAndCost = async () => {
    if (!roster || roster.assignments.length === 0) return;
    try {
      const [valRes, costRes] = await Promise.all([
        apiClient.post<IndependentValidationResponse>(
          "/compliance/validate-roster",
          {
            start_date: startDate,
            num_days: Number(numDays),
            regime,
            assignments: roster.assignments.map((a) => ({
              date: a.date,
              shift_type_id: a.shift_type_id,
              staff_id: a.staff_id,
            })),
          },
          { baseURL: "http://localhost:8000" }
        ),
        apiClient.post<CostEstimateResponse>(
          "/compliance/cost-estimate",
          {
            regime,
            assignments: roster.assignments.map((a) => ({
              date: a.date,
              staff_id: a.staff_id,
              staff_name: a.staff_name,
              net_minutes: a.net_minutes,
              is_night: a.is_night,
            })),
          },
          { baseURL: "http://localhost:8000" }
        ),
      ]);
      setAuditResult(valRes.data);
      setCostResult(costRes.data);
    } catch {
      setError("Could not run independent compliance audit or cost estimate.");
    }
  };

  const dateColumns = useMemo(() => buildDateRange(startDate, numDays), [startDate, numDays]);

  const distinctShifts = useMemo(() => {
    if (!roster) return [];
    return Array.from(new Set(roster.assignments.map((a) => a.shift_name)));
  }, [roster]);

  const scheduledStaffOptions = useMemo(() => {
    if (!roster) return [];
    const seen = new Map<number, { staff_id: number; employee_code: string; staff_name: string }>();
    for (const a of roster.assignments) {
      if (!seen.has(a.staff_id)) {
        seen.set(a.staff_id, {
          staff_id: a.staff_id,
          employee_code: a.employee_code,
          staff_name: a.staff_name,
        });
      }
    }
    return Array.from(seen.values());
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

  const lockedCount = useMemo(
    () => (roster ? roster.assignments.filter((a) => a.is_locked).length : 0),
    [roster]
  );

  const exportCsv = () => {
    if (!roster || roster.assignments.length === 0) return;
    const header = [
      "Date",
      "Employee Code",
      "Staff Name",
      "Shift Name",
      "Net Hours",
      "Night Shift",
      "Locked",
      "Diff Status",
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
      a.is_locked ? "Yes" : "No",
      a.diff_status || "UNCHANGED",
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
              Click any assigned shift to lock, unlock, or manually override with live Sri Lankan labour compliance checks.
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
              <option value="shop_and_office">Shop &amp; Office Act (45h/wk)</option>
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
            backgroundColor: "#fee2e2",
            color: "#991b1b",
            fontSize: "0.875rem",
            fontWeight: 500,
          }}
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          style={{
            padding: "0.875rem 1rem",
            borderRadius: "0.5rem",
            backgroundColor: "#dcfce7",
            color: "#166534",
            fontSize: "0.875rem",
            fontWeight: 600,
          }}
        >
          {notice}
        </div>
      )}

      {overrideWarnings.length > 0 && (
        <div
          style={{
            padding: "0.875rem 1rem",
            borderRadius: "0.5rem",
            backgroundColor: "#fffbeb",
            border: "1px solid #fde68a",
            color: "#92400e",
            fontSize: "0.8125rem",
          }}
        >
          <strong>Coverage Warnings after Manual Override:</strong>{" "}
          {overrideWarnings.join(" • ")}
        </div>
      )}

      {/* Infeasible Diagnostics Banner + [SC-303] Drawer Trigger */}
      {roster && roster.status === "INFEASIBLE" && (
        <section
          style={{
            backgroundColor: "#fef2f2",
            border: "1px solid #fecaca",
            borderRadius: "0.75rem",
            padding: "1.25rem",
            color: "#991b1b",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "1rem",
          }}
        >
          <div style={{ flex: "1 1 320px" }}>
            <h2 style={{ fontSize: "1.0625rem", fontWeight: 700, marginBottom: "0.4rem" }}>
              Infeasible Schedule ({roster.rule_pack_version} • {roster.regime})
            </h2>
            <p style={{ fontSize: "0.875rem", margin: 0 }}>
              Found {roster.structured_diagnostics?.length || roster.diagnostics.length} statutory or capacity conflict(s) preventing a compliant roster.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDiagnosticsOpen(true)}
            style={{
              padding: "0.5rem 1rem",
              borderRadius: "0.375rem",
              border: "none",
              backgroundColor: "#991b1b",
              color: "#ffffff",
              fontSize: "0.8125rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Open Smart Diagnostics Drawer
          </button>
        </section>
      )}

      {/* Feasible / Optimal Output */}
      {roster && roster.status !== "INFEASIBLE" && (
        <>
          {repairSummary && (
            <section
              style={{
                backgroundColor: "#fffbeb",
                border: "1px solid #fde68a",
                borderRadius: "0.75rem",
                padding: "1rem 1.25rem",
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.75rem",
              }}
            >
              <div>
                <div style={{ fontWeight: 700, color: "#92400e", fontSize: "0.9375rem" }}>
                  Minimal-Disruption Auto-Repair Applied
                </div>
                <div style={{ fontSize: "0.8125rem", color: "#78350f", marginTop: "0.2rem" }}>
                  Preserved <strong>{repairSummary.unchanged}</strong> existing shifts • Updated{" "}
                  <strong>{repairSummary.changed}</strong> assignments • Removed{" "}
                  <strong>{repairSummary.removed.length}</strong> absent shifts
                </div>
              </div>
              <div style={{ display: "flex", gap: "0.4rem", fontSize: "0.75rem", fontWeight: 700 }}>
                <span style={{ backgroundColor: "#e2e8f0", color: "#334155", padding: "0.2rem 0.5rem", borderRadius: "999px" }}>
                  UNCHANGED: {repairSummary.unchanged}
                </span>
                <span style={{ backgroundColor: "#fef3c7", color: "#92400e", padding: "0.2rem 0.5rem", borderRadius: "999px" }}>
                  REASSIGNED/ADDED: {repairSummary.changed}
                </span>
              </div>
            </section>
          )}

          {/* Summary & Action Toolbar */}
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
                {roster.total_assignments} Assignments • {staffRows.length} Active Staff
              </span>
              {lockedCount > 0 && (
                <span
                  style={{
                    backgroundColor: "#f1f5f9",
                    color: "#0f172a",
                    padding: "0.2rem 0.65rem",
                    borderRadius: "999px",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                  }}
                >
                  Locked: {lockedCount}
                </span>
              )}
              {roster.fairness && (
                <span
                  style={{
                    backgroundColor: "#e0e7ff",
                    color: "#3730a3",
                    padding: "0.2rem 0.65rem",
                    borderRadius: "999px",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                  }}
                >
                  Fairness: {roster.fairness.overall_score}/100
                </span>
              )}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center" }}>
              <button
                type="button"
                disabled={savingVersion}
                onClick={() => void handleSaveVersion()}
                style={{
                  padding: "0.375rem 0.75rem",
                  borderRadius: "0.375rem",
                  border: "none",
                  backgroundColor: "#2563eb",
                  color: "#ffffff",
                  fontSize: "0.8125rem",
                  fontWeight: 600,
                  cursor: savingVersion ? "wait" : "pointer",
                }}
              >
                {savingVersion ? "Saving..." : "Save Version"}
              </button>

              {activeVersionId !== null && (
                <>
                  <button
                    type="button"
                    onClick={() => void handlePublishVersion(activeVersionId)}
                    style={{
                      padding: "0.375rem 0.75rem",
                      borderRadius: "0.375rem",
                      border: "none",
                      backgroundColor: "#16a34a",
                      color: "#ffffff",
                      fontSize: "0.8125rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Publish
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadExport(activeVersionId, "xlsx")}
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
                    Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadExport(activeVersionId, "pdf")}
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
                    PDF (.pdf)
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setRepairModalOpen(true)}
                style={{
                  padding: "0.375rem 0.75rem",
                  borderRadius: "0.375rem",
                  border: "none",
                  backgroundColor: "#d97706",
                  color: "#ffffff",
                  fontSize: "0.8125rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Mark Absent &amp; Auto-Repair
              </button>

              <button
                type="button"
                onClick={() => void handleRunAuditAndCost()}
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
                Audit &amp; Cost
              </button>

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
                {viewMode === "matrix" ? "List View" : "Matrix View"}
              </button>

              <button
                type="button"
                onClick={exportCsv}
                style={{
                  padding: "0.375rem 0.75rem",
                  borderRadius: "0.375rem",
                  border: "none",
                  backgroundColor: "#0f766e",
                  color: "#ffffff",
                  fontSize: "0.8125rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                CSV
              </button>
            </div>
          </div>

          {(auditResult || costResult) && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                gap: "1rem",
              }}
            >
              {auditResult && (
                <div
                  style={{
                    backgroundColor: "var(--color-bg-surface)",
                    border: "1px solid var(--color-border)",
                    borderRadius: "0.75rem",
                    padding: "1rem 1.25rem",
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                    Independent Statutory Audit ({auditResult.rule_pack_version})
                  </div>
                  <div
                    style={{
                      marginTop: "0.4rem",
                      fontSize: "0.8125rem",
                      fontWeight: 600,
                      color: auditResult.valid ? "#166534" : "#991b1b",
                    }}
                  >
                    {auditResult.valid
                      ? `PASSED (${auditResult.checked_assignments} assignments verified, 0 violations)`
                      : `${auditResult.violation_count} violations detected`}
                  </div>
                </div>
              )}

              {costResult && (
                <div
                  style={{
                    backgroundColor: "var(--color-bg-surface)",
                    border: "1px solid var(--color-border)",
                    borderRadius: "0.75rem",
                    padding: "1rem 1.25rem",
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                    Payroll &amp; Overtime Estimate ({costResult.currency})
                  </div>
                  <div style={{ marginTop: "0.4rem", fontSize: "0.8125rem" }}>
                    Regular: <strong>{costResult.total_regular_hours}h</strong> • Overtime (1.5x):{" "}
                    <strong>{costResult.total_overtime_hours}h</strong> • Est. Total:{" "}
                    <strong>LKR {costResult.grand_total_lkr.toLocaleString()}</strong>
                  </div>
                </div>
              )}
            </div>
          )}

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
                        <th key={d} style={{ padding: "0.625rem 0.5rem", textAlign: "center", minWidth: "110px" }}>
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
                        const isChanged =
                          cell?.diff_status === "REASSIGNED" || cell?.diff_status === "ADDED";
                        return (
                          <td key={d} style={{ padding: "0.5rem", textAlign: "center" }}>
                            {cell ? (
                              <button
                                type="button"
                                onClick={() => openOverrideModal(cell)}
                                title="Click to lock, unlock, or manually override this shift"
                                style={{
                                  display: "inline-flex",
                                  flexDirection: "column",
                                  alignItems: "center",
                                  gap: "0.2rem",
                                  padding: "0.3rem 0.5rem",
                                  borderRadius: "0.375rem",
                                  border: cell.is_locked ? "2px solid #0f172a" : "1px solid transparent",
                                  backgroundColor: cell.is_night ? "#e0e7ff" : "#ccfbf1",
                                  color: cell.is_night ? "#3730a3" : "#115e59",
                                  fontWeight: 600,
                                  fontSize: "0.75rem",
                                  cursor: "pointer",
                                }}
                              >
                                <span>{cell.shift_name}</span>
                                {cell.is_locked && (
                                  <span
                                    style={{
                                      fontSize: "0.6rem",
                                      fontWeight: 700,
                                      padding: "0.05rem 0.3rem",
                                      borderRadius: "999px",
                                      backgroundColor: "#0f172a",
                                      color: "#ffffff",
                                    }}
                                  >
                                    LOCKED
                                  </span>
                                )}
                                {isChanged && (
                                  <span
                                    style={{
                                      fontSize: "0.6rem",
                                      fontWeight: 700,
                                      padding: "0.05rem 0.3rem",
                                      borderRadius: "999px",
                                      backgroundColor: cell.diff_status === "ADDED" ? "#dcfce7" : "#fef3c7",
                                      color: cell.diff_status === "ADDED" ? "#166534" : "#92400e",
                                    }}
                                  >
                                    {cell.diff_status}
                                  </span>
                                )}
                              </button>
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
                    <th style={{ padding: "0.625rem 1rem" }}>Lock</th>
                    <th style={{ padding: "0.625rem 1rem" }}>Diff Status</th>
                    <th style={{ padding: "0.625rem 1rem" }}>Duration</th>
                    <th style={{ padding: "0.625rem 1rem", textAlign: "right" }}>Action</th>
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
                      <td style={{ padding: "0.625rem 1rem" }}>
                        {item.is_locked ? (
                          <span style={{ fontSize: "0.7rem", fontWeight: 700, padding: "0.15rem 0.45rem", borderRadius: "999px", backgroundColor: "#0f172a", color: "#ffffff" }}>
                            LOCKED
                          </span>
                        ) : (
                          <span style={{ fontSize: "0.7rem", color: "#64748b" }}>Open</span>
                        )}
                      </td>
                      <td style={{ padding: "0.625rem 1rem" }}>
                        <span
                          style={{
                            fontSize: "0.7rem",
                            fontWeight: 700,
                            padding: "0.15rem 0.45rem",
                            borderRadius: "999px",
                            backgroundColor:
                              item.diff_status === "REASSIGNED"
                                ? "#fef3c7"
                                : item.diff_status === "ADDED"
                                  ? "#dcfce7"
                                  : "#f1f5f9",
                            color:
                              item.diff_status === "REASSIGNED"
                                ? "#92400e"
                                : item.diff_status === "ADDED"
                                  ? "#166534"
                                  : "#475569",
                          }}
                        >
                          {item.diff_status || "UNCHANGED"}
                        </span>
                      </td>
                      <td style={{ padding: "0.625rem 1rem" }}>{formatHours(item.net_minutes)}</td>
                      <td style={{ padding: "0.625rem 1rem", textAlign: "right" }}>
                        <button
                          type="button"
                          onClick={() => openOverrideModal(item)}
                          style={{
                            padding: "0.25rem 0.55rem",
                            borderRadius: "0.375rem",
                            border: "1px solid var(--color-border)",
                            backgroundColor: "#ffffff",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          Lock / Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}

      {/* [SC-209] Persisted Roster Version History & Export Table */}
      {versions.length > 0 && (
        <section
          style={{
            backgroundColor: "var(--color-bg-surface)",
            border: "1px solid var(--color-border)",
            borderRadius: "0.75rem",
            padding: "1.25rem",
            overflowX: "auto",
          }}
        >
          <h2 style={{ fontSize: "1.0625rem", fontWeight: 700, marginBottom: "0.75rem" }}>
            Saved Roster Version History &amp; Exports
          </h2>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
            <thead>
              <tr style={{ backgroundColor: "#f1f5f9", textAlign: "left" }}>
                <th style={{ padding: "0.6rem 0.75rem" }}>Version</th>
                <th style={{ padding: "0.6rem 0.75rem" }}>Roster</th>
                <th style={{ padding: "0.6rem 0.75rem" }}>Start Date</th>
                <th style={{ padding: "0.6rem 0.75rem" }}>Status</th>
                <th style={{ padding: "0.6rem 0.75rem" }}>Assignments</th>
                <th style={{ padding: "0.6rem 0.75rem", textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {versions.map((v) => (
                <tr key={v.id} style={{ borderTop: "1px solid var(--color-border)" }}>
                  <td style={{ padding: "0.6rem 0.75rem", fontWeight: 700 }}>v{v.version_number}</td>
                  <td style={{ padding: "0.6rem 0.75rem" }}>{v.roster_name}</td>
                  <td style={{ padding: "0.6rem 0.75rem", fontFamily: "monospace" }}>{v.start_date}</td>
                  <td style={{ padding: "0.6rem 0.75rem" }}>
                    <span
                      style={{
                        fontSize: "0.7rem",
                        fontWeight: 700,
                        padding: "0.15rem 0.5rem",
                        borderRadius: "999px",
                        backgroundColor: v.is_published ? "#dcfce7" : "#fef3c7",
                        color: v.is_published ? "#166534" : "#92400e",
                      }}
                    >
                      {v.is_published ? `PUBLISHED (${v.published_by || "Supervisor"})` : "DRAFT"}
                    </span>
                  </td>
                  <td style={{ padding: "0.6rem 0.75rem" }}>{v.assignment_count}</td>
                  <td style={{ padding: "0.6rem 0.75rem", textAlign: "right" }}>
                    <div style={{ display: "inline-flex", gap: "0.4rem" }}>
                      {!v.is_published && (
                        <button
                          type="button"
                          onClick={() => void handlePublishVersion(v.id)}
                          style={{
                            padding: "0.25rem 0.55rem",
                            borderRadius: "0.375rem",
                            border: "none",
                            backgroundColor: "#16a34a",
                            color: "#ffffff",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          Publish
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDownloadExport(v.id, "xlsx")}
                        style={{
                          padding: "0.25rem 0.55rem",
                          borderRadius: "0.375rem",
                          border: "1px solid var(--color-border)",
                          backgroundColor: "#ffffff",
                          fontSize: "0.75rem",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        Excel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownloadExport(v.id, "pdf")}
                        style={{
                          padding: "0.25rem 0.55rem",
                          borderRadius: "0.375rem",
                          border: "1px solid var(--color-border)",
                          backgroundColor: "#ffffff",
                          fontSize: "0.75rem",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        PDF
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* [SC-303] Smart Diagnostics Slide-Over Drawer */}
      {diagnosticsOpen && roster && roster.status === "INFEASIBLE" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Smart Infeasibility Diagnostics"
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.45)",
            display: "flex",
            justifyContent: "flex-end",
            zIndex: 60,
          }}
        >
          <aside
            style={{
              width: "100%",
              maxWidth: "460px",
              height: "100%",
              backgroundColor: "#ffffff",
              padding: "1.5rem",
              overflowY: "auto",
              boxShadow: "-10px 0 25px rgba(0, 0, 0, 0.15)",
              display: "flex",
              flexDirection: "column",
              gap: "1rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h2 style={{ fontSize: "1.125rem", fontWeight: 700, color: "#991b1b" }}>
                  Smart Diagnostics Drawer
                </h2>
                <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.15rem" }}>
                  Rule Pack: {roster.rule_pack_version} • Regime: {roster.regime}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDiagnosticsOpen(false)}
                style={{
                  padding: "0.35rem 0.65rem",
                  borderRadius: "0.375rem",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "#f8fafc",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                Close
              </button>
            </div>

            {roster.structured_diagnostics && roster.structured_diagnostics.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}>
                {roster.structured_diagnostics.map((item, idx) => (
                  <div
                    key={`${item.rule_code}-${item.affected_date}-${idx}`}
                    style={{
                      border: "1px solid #fecaca",
                      backgroundColor: "#fef2f2",
                      borderRadius: "0.625rem",
                      padding: "0.875rem",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                      <span
                        style={{
                          fontSize: "0.7rem",
                          fontWeight: 700,
                          padding: "0.15rem 0.5rem",
                          borderRadius: "999px",
                          backgroundColor: "#991b1b",
                          color: "#ffffff",
                        }}
                      >
                        {item.rule_code}
                      </span>
                      <span style={{ fontSize: "0.72rem", color: "#7f1d1d", fontWeight: 600 }}>
                        {item.affected_date || "All Dates"}
                        {item.shift_name ? ` • ${item.shift_name}` : ""}
                      </span>
                    </div>
                    <p style={{ fontSize: "0.8125rem", color: "#7f1d1d", marginTop: "0.5rem", lineHeight: 1.45 }}>
                      {item.summary}
                    </p>
                    <div
                      style={{
                        marginTop: "0.5rem",
                        padding: "0.5rem 0.625rem",
                        borderRadius: "0.375rem",
                        backgroundColor: "#ffffff",
                        border: "1px solid #fecaca",
                        fontSize: "0.78rem",
                        color: "#0f172a",
                      }}
                    >
                      <strong>Suggested Fix:</strong> {item.suggested_action}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <ul style={{ margin: 0, paddingLeft: "1.25rem", fontSize: "0.875rem", color: "#7f1d1d" }}>
                {roster.diagnostics.map((d) => (
                  <li key={d} style={{ marginBottom: "0.5rem" }}>
                    {d}
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}

      {/* [SC-303] Interactive Shift Lock & Manual Override Modal */}
      {overrideTarget && roster && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Lock or Override Shift Assignment"
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
            zIndex: 55,
          }}
        >
          <div
            style={{
              backgroundColor: "#ffffff",
              borderRadius: "0.75rem",
              padding: "1.5rem",
              width: "100%",
              maxWidth: "460px",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.15)",
            }}
          >
            <h2 style={{ fontSize: "1.125rem", fontWeight: 700 }}>
              Lock / Manual Override Shift
            </h2>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", marginTop: "0.25rem" }}>
              {overrideTarget.staff_name} ({overrideTarget.employee_code}) • {overrideTarget.date}
            </p>

            {overrideError && (
              <div
                style={{
                  marginTop: "0.75rem",
                  padding: "0.625rem 0.75rem",
                  borderRadius: "0.375rem",
                  backgroundColor: "#fee2e2",
                  color: "#991b1b",
                  fontSize: "0.8rem",
                }}
              >
                {overrideError}
              </div>
            )}

            <form
              onSubmit={handleApplyOverride}
              style={{ display: "flex", flexDirection: "column", gap: "0.875rem", marginTop: "1rem" }}
            >
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.25rem" }}>
                  Assigned Shift
                </label>
                <select
                  value={overrideShiftId}
                  onChange={(e) => setOverrideShiftId(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.5rem",
                    borderRadius: "0.375rem",
                    border: "1px solid var(--color-border)",
                  }}
                >
                  {shiftTypes.map((st) => (
                    <option key={st.id} value={String(st.id)}>
                      {st.name}
                    </option>
                  ))}
                  {!shiftTypes.some((st) => st.id === overrideTarget.shift_type_id) && (
                    <option value={String(overrideTarget.shift_type_id)}>
                      {overrideTarget.shift_name}
                    </option>
                  )}
                  <option value="CLEAR">— Clear Shift (Day Off) —</option>
                </select>
              </div>

              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  fontSize: "0.8125rem",
                  fontWeight: 500,
                }}
              >
                <input
                  type="checkbox"
                  checked={overrideLocked}
                  onChange={(e) => setOverrideLocked(e.target.checked)}
                />
                Lock this shift so CP-SAT preserves it on re-generation
              </label>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.5rem" }}>
                <button
                  type="button"
                  onClick={() => setOverrideTarget(null)}
                  style={{
                    padding: "0.5rem 0.875rem",
                    borderRadius: "0.375rem",
                    border: "1px solid var(--color-border)",
                    backgroundColor: "#ffffff",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={overrideSubmitting}
                  style={{
                    padding: "0.5rem 1rem",
                    borderRadius: "0.375rem",
                    border: "none",
                    backgroundColor: "var(--color-primary)",
                    color: "#ffffff",
                    fontWeight: 600,
                    cursor: overrideSubmitting ? "wait" : "pointer",
                  }}
                >
                  {overrideSubmitting ? "Validating..." : "Apply Override"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* [SC-208] Mark Absent & Auto-Repair Modal */}
      {repairModalOpen && roster && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mark Absent and Auto-Repair"
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
            zIndex: 50,
          }}
        >
          <div
            style={{
              backgroundColor: "#ffffff",
              borderRadius: "0.75rem",
              padding: "1.5rem",
              width: "100%",
              maxWidth: "440px",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.15)",
            }}
          >
            <h2 style={{ fontSize: "1.125rem", fontWeight: 700 }}>
              Mark Absent &amp; Auto-Repair Roster
            </h2>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", marginTop: "0.3rem" }}>
              Select an unavailable employee and date. CP-SAT will re-solve with minimal disruption to unaffected shifts.
            </p>

            <form
              onSubmit={handleAutoRepair}
              style={{ display: "flex", flexDirection: "column", gap: "0.875rem", marginTop: "1rem" }}
            >
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.25rem" }}>
                  Absent Employee
                </label>
                <select
                  value={absentStaffId}
                  onChange={(e) => setAbsentStaffId(Number(e.target.value))}
                  required
                  style={{
                    width: "100%",
                    padding: "0.5rem",
                    borderRadius: "0.375rem",
                    border: "1px solid var(--color-border)",
                  }}
                >
                  {scheduledStaffOptions.map((s) => (
                    <option key={s.staff_id} value={s.staff_id}>
                      {s.employee_code} — {s.staff_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.25rem" }}>
                  Absent Date (Leave blank for entire window)
                </label>
                <select
                  value={absentDate}
                  onChange={(e) => setAbsentDate(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.5rem",
                    borderRadius: "0.375rem",
                    border: "1px solid var(--color-border)",
                  }}
                >
                  <option value="">All Dates in Horizon</option>
                  {dateColumns.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.5rem" }}>
                <button
                  type="button"
                  onClick={() => setRepairModalOpen(false)}
                  style={{
                    padding: "0.5rem 0.875rem",
                    borderRadius: "0.375rem",
                    border: "1px solid var(--color-border)",
                    backgroundColor: "#ffffff",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={repairing}
                  style={{
                    padding: "0.5rem 1rem",
                    borderRadius: "0.375rem",
                    border: "none",
                    backgroundColor: "#d97706",
                    color: "#ffffff",
                    fontWeight: 600,
                    cursor: repairing ? "wait" : "pointer",
                  }}
                >
                  {repairing ? "Repairing..." : "Run Auto-Repair"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
