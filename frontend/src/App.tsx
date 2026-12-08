import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./components/AppShell";
import { AuthProvider } from "./context/AuthContext";
import LoginPage from "./pages/LoginPage";
import RosterPage from "./pages/RosterPage";
import ShiftCoveragePage from "./pages/ShiftCoveragePage";
import StaffManagementPage from "./pages/StaffManagementPage";

function DashboardPage() {
  return (
    <div
      style={{
        backgroundColor: "var(--color-bg-surface)",
        border: "1px solid var(--color-border)",
        borderRadius: "0.75rem",
        padding: "1.5rem",
      }}
    >
      <h1 style={{ fontSize: "1.375rem", fontWeight: 600 }}>ShiftCore Operations Overview</h1>
      <p style={{ color: "var(--color-text-muted)", marginTop: "0.5rem" }}>
        Use the sidebar to configure workplace templates, manage staff skills/contracts, define shift coverage requirements, and generate compliant rosters.
      </p>
    </div>
  );
}

function PlaceholderModule({ title }: { title: string }) {
  return (
    <div
      style={{
        backgroundColor: "var(--color-bg-surface)",
        border: "1px solid var(--color-border)",
        borderRadius: "0.75rem",
        padding: "1.5rem",
      }}
    >
      <h1 style={{ fontSize: "1.375rem", fontWeight: 600 }}>{title}</h1>
      <p style={{ color: "var(--color-text-muted)", marginTop: "0.5rem" }}>
        Ready for Sprint 1 screen implementation.
      </p>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <AppShell>
                <DashboardPage />
              </AppShell>
            }
          />
          <Route
            path="/workplace"
            element={
              <AppShell>
                <PlaceholderModule title="Workplace Setup" />
              </AppShell>
            }
          />
          <Route
            path="/staff"
            element={
              <AppShell>
                <StaffManagementPage />
              </AppShell>
            }
          />
          <Route
            path="/shifts"
            element={
              <AppShell>
                <ShiftCoveragePage />
              </AppShell>
            }
          />
          <Route
            path="/roster"
            element={
              <AppShell>
                <RosterPage />
              </AppShell>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}