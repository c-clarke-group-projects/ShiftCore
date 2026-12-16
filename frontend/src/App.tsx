import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./components/AppShell";
import { AuthProvider } from "./context/AuthContext";
import AnalyticsPage from "./pages/AnalyticsPage";
import LeaveManagementPage from "./pages/LeaveManagementPage";
import LoginPage from "./pages/LoginPage";
import RosterPage from "./pages/RosterPage";
import ShiftCoveragePage from "./pages/ShiftCoveragePage";
import StaffManagementPage from "./pages/StaffManagementPage";
import WorkplaceSetupPage from "./pages/WorkplaceSetupPage";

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
        Use the navigation menu to configure workplace templates, manage staff skills/contracts, approve leave &amp; unavailability requests, generate or auto-repair compliant rosters, and review fairness &amp; overtime payroll analytics.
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
                <WorkplaceSetupPage />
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
            path="/leaves"
            element={
              <AppShell>
                <LeaveManagementPage />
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
          <Route
            path="/analytics"
            element={
              <AppShell>
                <AnalyticsPage />
              </AppShell>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
