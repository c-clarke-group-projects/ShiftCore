import { type FormEvent, useEffect, useState } from "react";
import apiClient from "../api/client";
import type { StaffMember } from "../types";

interface SkillItem {
  id: number;
  name: string;
  description?: string;
}

export default function StaffManagementPage() {
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Create Staff Form State
  const [employeeCode, setEmployeeCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [roleTitle, setRoleTitle] = useState("");

  // Skill Creation & Assignment State
  const [newSkillName, setNewSkillName] = useState("");
  const [selectedStaffId, setSelectedStaffId] = useState<number | "">("");
  const [selectedSkillId, setSelectedSkillId] = useState<number | "">("");

  // Contract Update State
  const [contractStaffId, setContractStaffId] = useState<number | "">("");
  const [contractType, setContractType] = useState("full_time");
  const [maxWeeklyHours, setMaxWeeklyHours] = useState(45);
  const [minRestHours, setMinRestHours] = useState(11);

  const fetchData = async () => {
    setLoading(true);
    setError("");
    try {
      const [staffRes, skillsRes] = await Promise.all([
        apiClient.get("/staff"),
        apiClient.get("/skills"),
      ]);
      setStaffList(staffRes.data);
      setSkills(skillsRes.data);
    } catch {
      setError("Could not load staff or skills from API. Ensure backend server is running.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateStaff = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    try {
      await apiClient.post("/staff", {
        employee_code: employeeCode.trim(),
        full_name: fullName.trim(),
        email: email.trim(),
        role_title: roleTitle.trim(),
        is_active: true,
      });
      setEmployeeCode("");
      setFullName("");
      setEmail("");
      setRoleTitle("");
      setSuccessMsg("Staff member added successfully.");
      await fetchData();
    } catch {
      setError("Failed to create staff member. Check duplicate employee code or email.");
    }
  };

  const handleCreateSkill = async (e: FormEvent) => {
    e.preventDefault();
    if (!newSkillName.trim()) return;
    setError("");
    setSuccessMsg("");
    try {
      await apiClient.post("/skills", { name: newSkillName.trim() });
      setNewSkillName("");
      setSuccessMsg("Skill added.");
      await fetchData();
    } catch {
      setError("Failed to add skill.");
    }
  };

  const handleAssignSkill = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedStaffId || !selectedSkillId) return;
    setError("");
    setSuccessMsg("");
    try {
      await apiClient.post(`/staff/${selectedStaffId}/skills`, {
        skill_id: Number(selectedSkillId),
      });
      setSuccessMsg("Skill assigned to staff member.");
      await fetchData();
    } catch {
      setError("Failed to assign skill.");
    }
  };

  const handleSaveContract = async (e: FormEvent) => {
    e.preventDefault();
    if (!contractStaffId) return;
    setError("");
    setSuccessMsg("");
    try {
      await apiClient.put(`/staff/${contractStaffId}/contract`, {
        contract_type: contractType,
        max_weekly_hours: Number(maxWeeklyHours),
        min_rest_hours: Number(minRestHours),
      });
      setSuccessMsg("Contract rules updated.");
    } catch {
      setError("Failed to update staff contract.");
    }
  };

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

      {/* Add Staff Card */}
      <section
        style={{
          backgroundColor: "var(--color-bg-surface)",
          border: "1px solid var(--color-border)",
          borderRadius: "0.75rem",
          padding: "1.5rem",
        }}
      >
        <h2 style={{ fontSize: "1.125rem", fontWeight: 600, marginBottom: "1rem" }}>
          Register Staff Member
        </h2>
        <form
          onSubmit={handleCreateStaff}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: "0.75rem",
            alignItems: "end",
          }}
        >
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 500, marginBottom: "0.25rem" }}>
              Employee Code
            </label>
            <input
              required
              placeholder="EMP-001"
              value={employeeCode}
              onChange={(e) => setEmployeeCode(e.target.value)}
              style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 500, marginBottom: "0.25rem" }}>
              Full Name
            </label>
            <input
              required
              placeholder="Nimal Perera"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 500, marginBottom: "0.25rem" }}>
              Email
            </label>
            <input
              type="email"
              required
              placeholder="nimal@shiftcore.lk"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 500, marginBottom: "0.25rem" }}>
              Role Title
            </label>
            <input
              required
              placeholder="Line Supervisor"
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
            />
          </div>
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
            + Add Staff
          </button>
        </form>
      </section>

      {/* Skills & Contract Configuration Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1.5rem" }}>
        {/* Skills Card */}
        <section
          style={{
            backgroundColor: "var(--color-bg-surface)",
            border: "1px solid var(--color-border)",
            borderRadius: "0.75rem",
            padding: "1.5rem",
          }}
        >
          <h2 style={{ fontSize: "1.125rem", fontWeight: 600, marginBottom: "1rem" }}>
            Skills &amp; Certifications
          </h2>
          <form onSubmit={handleCreateSkill} style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
            <input
              placeholder="New skill (e.g., First Aid, Forklift)"
              value={newSkillName}
              onChange={(e) => setNewSkillName(e.target.value)}
              style={{ flex: 1, padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
            />
            <button
              type="submit"
              style={{
                padding: "0.5rem 0.875rem",
                borderRadius: "0.375rem",
                border: "none",
                backgroundColor: "var(--color-secondary)",
                color: "#ffffff",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Add Skill
            </button>
          </form>

          <form onSubmit={handleAssignSkill} style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <select
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value ? Number(e.target.value) : "")}
              style={{ padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
            >
              <option value="">Select staff member...</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.employee_code} — {s.full_name}
                </option>
              ))}
            </select>
            <select
              value={selectedSkillId}
              onChange={(e) => setSelectedSkillId(e.target.value ? Number(e.target.value) : "")}
              style={{ padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
            >
              <option value="">Select skill...</option>
              {skills.map((sk) => (
                <option key={sk.id} value={sk.id}>
                  {sk.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              style={{
                padding: "0.5rem",
                borderRadius: "0.375rem",
                border: "none",
                backgroundColor: "var(--color-primary)",
                color: "#ffffff",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Assign Skill to Staff
            </button>
          </form>
        </section>

        {/* Contract Rules Card */}
        <section
          style={{
            backgroundColor: "var(--color-bg-surface)",
            border: "1px solid var(--color-border)",
            borderRadius: "0.75rem",
            padding: "1.5rem",
          }}
        >
          <h2 style={{ fontSize: "1.125rem", fontWeight: 600, marginBottom: "1rem" }}>
            Contract &amp; Working-Hour Limits
          </h2>
          <form onSubmit={handleSaveContract} style={{ display: "flex", flexDirection: "column", gap: "0.625rem" }}>
            <select
              required
              value={contractStaffId}
              onChange={(e) => setContractStaffId(e.target.value ? Number(e.target.value) : "")}
              style={{ padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
            >
              <option value="">Select staff member...</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.employee_code} — {s.full_name}
                </option>
              ))}
            </select>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0.5rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", marginBottom: "0.25rem" }}>Type</label>
                <select
                  value={contractType}
                  onChange={(e) => setContractType(e.target.value)}
                  style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
                >
                  <option value="full_time">Full-Time</option>
                  <option value="part_time">Part-Time</option>
                  <option value="shift_worker">Shift Worker</option>
                </select>
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", marginBottom: "0.25rem" }}>Max Hrs/Wk</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={maxWeeklyHours}
                  onChange={(e) => setMaxWeeklyHours(Number(e.target.value))}
                  style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", marginBottom: "0.25rem" }}>Min Rest (h)</label>
                <input
                  type="number"
                  min={8}
                  max={24}
                  value={minRestHours}
                  onChange={(e) => setMinRestHours(Number(e.target.value))}
                  style={{ width: "100%", padding: "0.5rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}
                />
              </div>
            </div>

            <button
              type="submit"
              style={{
                padding: "0.5rem",
                borderRadius: "0.375rem",
                border: "none",
                backgroundColor: "var(--color-primary)",
                color: "#ffffff",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Save Contract Rules
            </button>
          </form>
        </section>
      </div>

      {/* Staff Roster Directory Table */}
      <section
        style={{
          backgroundColor: "var(--color-bg-surface)",
          border: "1px solid var(--color-border)",
          borderRadius: "0.75rem",
          overflow: "hidden",
        }}
      >
        <div style={{ padding: "1rem 1.5rem", borderBottom: "1px solid var(--color-border)" }}>
          <h2 style={{ fontSize: "1.125rem", fontWeight: 600 }}>
            Staff Directory ({staffList.length})
          </h2>
        </div>
        {loading ? (
          <div style={{ padding: "1.5rem", color: "var(--color-text-muted)" }}>Loading staff...</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
            <thead>
              <tr style={{ backgroundColor: "#f1f5f9", textAlign: "left" }}>
                <th style={{ padding: "0.75rem 1.5rem" }}>Code</th>
                <th style={{ padding: "0.75rem 1rem" }}>Name</th>
                <th style={{ padding: "0.75rem 1rem" }}>Email</th>
                <th style={{ padding: "0.75rem 1rem" }}>Role</th>
                <th style={{ padding: "0.75rem 1.5rem" }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {staffList.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: "1.5rem", color: "var(--color-text-muted)", textAlign: "center" }}>
                    No staff members registered yet. Add your first staff member above.
                  </td>
                </tr>
              ) : (
                staffList.map((member) => (
                  <tr key={member.id} style={{ borderTop: "1px solid var(--color-border)" }}>
                    <td style={{ padding: "0.75rem 1.5rem", fontFamily: "monospace", fontWeight: 600 }}>
                      {member.employee_code}
                    </td>
                    <td style={{ padding: "0.75rem 1rem", fontWeight: 500 }}>{member.full_name}</td>
                    <td style={{ padding: "0.75rem 1rem", color: "var(--color-text-muted)" }}>{member.email}</td>
                    <td style={{ padding: "0.75rem 1rem" }}>{member.role_title}</td>
                    <td style={{ padding: "0.75rem 1.5rem" }}>
                      <span
                        style={{
                          backgroundColor: member.is_active ? "var(--color-success-bg)" : "var(--color-danger-bg)",
                          color: member.is_active ? "var(--color-success-text)" : "var(--color-danger-text)",
                          padding: "0.2rem 0.6rem",
                          borderRadius: "999px",
                          fontSize: "0.75rem",
                          fontWeight: 600,
                        }}
                      >
                        {member.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}