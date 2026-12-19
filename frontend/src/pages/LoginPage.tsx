import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

export default function LoginPage() {
  const { login } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [email, setEmail] = useState("admin@shiftcore.lk");
  const [password, setPassword] = useState("Admin@123");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(email, password);
      navigate("/");
    } catch {
      setError("Invalid email or password. Please verify your credentials.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
        backgroundColor: "var(--color-bg-app)",
      }}
    >
      {/* Left Brand Showcase Panel */}
      <div
        style={{
          background: "linear-gradient(145deg, #07172b 0%, #0c2340 48%, #0e7490 100%)",
          color: "#f8fafc",
          padding: "3rem 2.5rem",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: "0.75rem",
              background: "linear-gradient(135deg, #3b82f6 0%, #14b8a6 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 800,
              fontSize: "1.25rem",
              boxShadow: "0 8px 20px rgba(20, 184, 166, 0.35)",
            }}
          >
            S
          </div>
          <span style={{ fontSize: "1.35rem", fontWeight: 700, letterSpacing: "-0.02em" }}>
            ShiftCore
          </span>
        </div>

        <div style={{ maxWidth: "460px", margin: "2.5rem 0" }}>
          <div
            style={{
              display: "inline-block",
              padding: "0.3rem 0.75rem",
              borderRadius: "999px",
              backgroundColor: "rgba(94, 234, 212, 0.16)",
              color: "#5eead4",
              fontSize: "0.75rem",
              fontWeight: 700,
              marginBottom: "1rem",
            }}
          >
            OR-Tools CP-SAT • SL-2026-v1
          </div>
          <h1 style={{ fontSize: "2.25rem", fontWeight: 800, lineHeight: 1.15, margin: 0 }}>
            Smarter shifts. Zero compliance headaches.
          </h1>
          <p style={{ color: "#cbd5e1", fontSize: "0.95rem", lineHeight: 1.6, marginTop: "1rem" }}>
            Generate fair, statutory-compliant rosters under Sri Lanka&apos;s Shop &amp; Office Act and Factories Ordinance with live diagnostics, LKR overtime analytics, and minimal-disruption auto-repair.
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: "0.75rem",
              marginTop: "2rem",
            }}
          >
            {[
              { val: "11h", label: "Rest Gap" },
              { val: "98%", label: "Coverage" },
              { val: "1.5x", label: "OT Audit" },
            ].map((stat) => (
              <div
                key={stat.label}
                style={{
                  padding: "0.85rem",
                  borderRadius: "0.75rem",
                  backgroundColor: "rgba(255,255,255,0.07)",
                  border: "1px solid rgba(255,255,255,0.12)",
                }}
              >
                <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#5eead4" }}>
                  {stat.val}
                </div>
                <div style={{ fontSize: "0.72rem", color: "#cbd5e1", marginTop: "0.15rem" }}>
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ fontSize: "0.78rem", color: "#94a3b8" }}>
          © 2026 ShiftCore Workforce Operations
        </div>
      </div>

      {/* Right Sign-In Form Panel */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "2rem 1.5rem",
          position: "relative",
        }}
      >
        <button
          type="button"
          onClick={toggleTheme}
          style={{
            position: "absolute",
            top: "1.25rem",
            right: "1.25rem",
            padding: "0.4rem 0.8rem",
            borderRadius: "999px",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--color-bg-surface)",
            color: "var(--color-text-main)",
            fontSize: "0.78rem",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {theme === "light" ? "🌙 Dark Mode" : "☀️ Light Mode"}
        </button>

        <div
          className="ocean-card ocean-fade-in"
          style={{
            width: "100%",
            maxWidth: "420px",
            padding: "2.25rem",
          }}
        >
          <h2 style={{ fontSize: "1.5rem", fontWeight: 800, margin: 0, color: "var(--color-text-main)" }}>
            Welcome back
          </h2>
          <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", marginTop: "0.35rem" }}>
            Sign in to manage rosters, compliance, and analytics.
          </p>

          {error && (
            <div
              style={{
                marginTop: "1rem",
                padding: "0.75rem",
                borderRadius: "0.5rem",
                backgroundColor: "var(--color-danger-bg)",
                color: "var(--color-danger-text)",
                fontSize: "0.8125rem",
                fontWeight: 500,
              }}
            >
              {error}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            style={{ marginTop: "1.5rem", display: "flex", flexDirection: "column", gap: "1rem" }}
          >
            <div>
              <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.375rem" }}>
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@shiftcore.lk"
                style={{
                  width: "100%",
                  padding: "0.6875rem 0.85rem",
                  borderRadius: "0.5rem",
                  fontSize: "0.875rem",
                }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.375rem" }}>
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{
                  width: "100%",
                  padding: "0.6875rem 0.85rem",
                  borderRadius: "0.5rem",
                  fontSize: "0.875rem",
                }}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="ocean-btn-primary"
              style={{
                marginTop: "0.5rem",
                padding: "0.75rem",
                fontSize: "0.9rem",
              }}
            >
              {loading ? "Signing in..." : "Sign In to ShiftCore"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
