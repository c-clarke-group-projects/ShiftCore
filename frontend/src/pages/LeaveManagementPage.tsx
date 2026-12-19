import { type FormEvent, useEffect, useState } from "react";
import apiClient from "../api/client";

interface StaffOption {
  id: number;
  employee_code: string;
  full_name: string;
  role_title: string;
}

interface LeaveItem {
  id: number;
  staff_id: number;
  employee_code: string;
  staff_name: string;
  leave_type: "annual" | "medical" | "unavailability";
  start_date: string;
  end_date: string;
  reason: string | null;
  status: "pending" | "approved" | "rejected";
}

export default function LeaveManagementPage() {
  const [staffList, setStaffList] = useState<StaffOption[]>([]);
  const [leaves, setLeaves] = useState<LeaveItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const [staffId, setStaffId] = useState<number>(0);
  const [leaveType, setLeaveType] = useState<"annual" | "medical" | "unavailability">("annual");
  const [startDate, setStartDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState<string>("");
  const [autoApprove, setAutoApprove] = useState<boolean>(false);

  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadData = async () => {
    try {
      const [staffRes, leavesRes] = await Promise.all([
        apiClient.get<StaffOption[]>("/staff"),
        apiClient.get<LeaveItem[]>("/leaves"),
      ]);
      setStaffList(staffRes.data);
      if (staffRes.data.length > 0 && staffId === 0) {
        setStaffId(staffRes.data[0].id);
      }
      setLeaves(leavesRes.data);
    } catch {
      setBanner({
        type: "error",
        text: "Failed to load staff or leave records. Verify backend API is running.",
      });
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!staffId) return;
    setSubmitting(true);
    setBanner(null);

    try {
      await apiClient.post("/leaves", {
        staff_id: Number(staffId),
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        reason: reason.trim() || null,
        auto_approve: autoApprove,
      });
      setReason("");
      setBanner({
        type: "success",
        text:
          autoApprove || leaveType === "unavailability"
            ? "Approved unavailability saved. CP-SAT solver will hard-block these dates."
            : "Leave request submitted for supervisor approval.",
      });
      await loadData();
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setBanner({
        type: "error",
        text: typeof detail === "string" ? detail : "Could not submit leave request.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (leaveId: number, status: "approved" | "rejected") => {
    setBanner(null);
    try {
      await apiClient.patch(`/leaves/${leaveId}/decision`, { status });
      setBanner({
        type: "success",
        text:
          status === "approved"
            ? `Leave #${leaveId} approved — dates are now blocked in CP-SAT roster generation.`
            : `Leave #${leaveId} rejected.`,
      });
      await loadData();
    } catch {
      setBanner({ type: "error", text: `Failed to update leave #${leaveId}.` });
    }
  };

  const filteredLeaves = leaves.filter((lv) =>
    statusFilter === "ALL" ? true : lv.status === statusFilter
  );

  const badgeStyle = (status: LeaveItem["status"]) => {
    if (status === "approved") return { bg: "#dcfce7", fg: "#166534" };
    if (status === "rejected") return { bg: "#fee2e2", fg: "#991b1b" };
    return { bg: "#fef3c7", fg: "#92400e" };
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem", width: "100%", minWidth: 0 }}>
      {banner && (
        <div
          style={{
            padding: "0.75rem 1rem",
            borderRadius: "0.5rem",
            backgroundColor: banner.type === "success" ? "#dcfce7" : "#fee2e2",
            color: banner.type === "success" ? "#166534" : "#991b1b",
            fontSize: "0.8125rem",
            fontWeight: 600,
            wordBreak: "break-word",
          }}
        >
          {banner.text}
        </div>
      )}

      {/* Request & Unavailability Submission Card (360px friendly responsive grid) */}
      <section
        style={{
          backgroundColor: "var(--color-bg-surface)",
          border: "1px solid var(--color-border)",
          borderRadius: "0.75rem",
          padding: "1.25rem",
        }}
      >
        <h1 style={{ fontSize: "1.1875rem", fontWeight: 700 }}>
          Leave, Medical &amp; Unavailability Requests
        </h1>
        <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", marginTop: "0.25rem" }}>
          Approved leaves and unavailability blocks are automatically enforced as hard exclusions in CP-SAT roster solves.
        </p>

        <form
          onSubmit={handleSubmit}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: "0.875rem",
            alignItems: "end",
            marginTop: "1rem",
          }}
        >
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.25rem" }}>
              Employee
            </label>
            <select
              value={staffId}
              onChange={(e) => setStaffId(Number(e.target.value))}
              required
              style={{
                width: "100%",
                padding: "0.5rem",
                borderRadius: "0.375rem",
                border: "1px solid var(--color-border)",
              }}
            >
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.employee_code} — {s.full_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.25rem" }}>
              Type
            </label>
            <select
              value={leaveType}
              onChange={(e) =>
                setLeaveType(e.target.value as "annual" | "medical" | "unavailability")
              }
              style={{
                width: "100%",
                padding: "0.5rem",
                borderRadius: "0.375rem",
                border: "1px solid var(--color-border)",
              }}
            >
              <option value="annual">Annual Leave</option>
              <option value="medical">Medical Leave</option>
              <option value="unavailability">Date Unavailability</option>
            </select>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.25rem" }}>
              From Date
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
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.25rem" }}>
              To Date
            </label>
            <input
              type="date"
              required
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              style={{
                width: "100%",
                padding: "0.5rem",
                borderRadius: "0.375rem",
                border: "1px solid var(--color-border)",
              }}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.25rem" }}>
              Reason / Note
            </label>
            <input
              type="text"
              placeholder="Optional note"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              style={{
                width: "100%",
                padding: "0.5rem",
                borderRadius: "0.375rem",
                border: "1px solid var(--color-border)",
              }}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
            <label style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.75rem" }}>
              <input
                type="checkbox"
                checked={autoApprove || leaveType === "unavailability"}
                disabled={leaveType === "unavailability"}
                onChange={(e) => setAutoApprove(e.target.checked)}
              />
              Approve immediately
            </label>
            <button
              type="submit"
              disabled={submitting || staffList.length === 0}
              style={{
                width: "100%",
                padding: "0.5625rem 1rem",
                borderRadius: "0.375rem",
                border: "none",
                backgroundColor: "var(--color-primary)",
                color: "#ffffff",
                fontWeight: 600,
                cursor: submitting ? "wait" : "pointer",
              }}
            >
              {submitting ? "Submitting..." : "Submit Request"}
            </button>
          </div>
        </form>
      </section>

      {/* Approval Queue Card */}
      <section
        style={{
          backgroundColor: "var(--color-bg-surface)",
          border: "1px solid var(--color-border)",
          borderRadius: "0.75rem",
          padding: "1.25rem",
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
          <h2 style={{ fontSize: "1.0625rem", fontWeight: 700 }}>
            Leave &amp; Unavailability Queue ({filteredLeaves.length})
          </h2>

          <select
            aria-label="Filter leave status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{
              padding: "0.375rem 0.625rem",
              borderRadius: "0.375rem",
              border: "1px solid var(--color-border)",
              fontSize: "0.8125rem",
            }}
          >
            <option value="ALL">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        {filteredLeaves.length === 0 ? (
          <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)" }}>
            No leave or unavailability records match the selected filter.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {filteredLeaves.map((lv) => {
              const badge = badgeStyle(lv.status);
              return (
                <div
                  key={lv.id}
                  style={{
                    border: "1px solid var(--color-border)",
                    borderRadius: "0.5rem",
                    padding: "0.875rem",
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "0.75rem",
                    backgroundColor: "#f8fafc",
                  }}
                >
                  <div style={{ minWidth: 0, flex: "1 1 220px" }}>
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem" }}>
                      <span style={{ fontWeight: 700, fontSize: "0.9rem" }}>{lv.staff_name}</span>
                      <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                        ({lv.employee_code})
                      </span>
                      <span
                        style={{
                          fontSize: "0.6875rem",
                          fontWeight: 700,
                          padding: "0.15rem 0.5rem",
                          borderRadius: "999px",
                          backgroundColor: badge.bg,
                          color: badge.fg,
                          textTransform: "uppercase",
                        }}
                      >
                        {lv.status}
                      </span>
                    </div>

                    <div style={{ fontSize: "0.8125rem", marginTop: "0.35rem" }}>
                      <strong style={{ textTransform: "capitalize" }}>{lv.leave_type}</strong>:{" "}
                      <span style={{ fontFamily: "monospace" }}>
                        {lv.start_date} → {lv.end_date}
                      </span>
                    </div>

                    {lv.reason && (
                      <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.2rem" }}>
                        Note: {lv.reason}
                      </div>
                    )}
                  </div>

                  {lv.status === "pending" && (
                    <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={() => void handleDecision(lv.id, "approved")}
                        style={{
                          padding: "0.4rem 0.75rem",
                          borderRadius: "0.375rem",
                          border: "none",
                          backgroundColor: "#16a34a",
                          color: "#ffffff",
                          fontSize: "0.75rem",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDecision(lv.id, "rejected")}
                        style={{
                          padding: "0.4rem 0.75rem",
                          borderRadius: "0.375rem",
                          border: "1px solid #fecaca",
                          backgroundColor: "#fef2f2",
                          color: "#991b1b",
                          fontSize: "0.75rem",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}