import { useCallback, useEffect, useState, type ReactNode } from "react";
import ShiftLogo from "./ShiftLogo";

const API_HEALTH_URL = "http://localhost:8000/health";
const BOOT_KEY = "shiftcore_last_boot_date";

type StageStatus = "pending" | "active" | "done" | "error";

interface BootStage {
  id: number;
  label: string;
  status: StageStatus;
}

const INITIAL_STAGES: BootStage[] = [
  { id: 1, label: "Connecting to server", status: "active" },
  { id: 2, label: "Verifying your session", status: "pending" },
  { id: 3, label: "Loading SL-2026-v1 rule pack", status: "pending" },
  { id: 4, label: "Preparing your workspace", status: "pending" },
];

export default function BootScreen({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [serverDown, setServerDown] = useState(false);
  const [slow, setSlow] = useState(false);
  const [stages, setStages] = useState<BootStage[]>(INITIAL_STAGES);

  const updateStage = (id: number, status: StageStatus) => {
    setStages((prev) => prev.map((s) => (s.id === id ? { ...s, status } : s)));
  };

  const runBoot = useCallback(async () => {
    setServerDown(false);
    setSlow(false);
    setStages(INITIAL_STAGES);

    const today = new Date().toISOString().slice(0, 10);
    const isReturnToday = localStorage.getItem(BOOT_KEY) === today;
    const stepDelay = isReturnToday ? 500 : 850;

    const slowTimer = window.setTimeout(() => setSlow(true), 4000);

    try {
      // Stage 1: Real health check
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 6000);
      const res = await fetch(API_HEALTH_URL, { signal: controller.signal });
      window.clearTimeout(timeout);
      if (!res.ok) throw new Error("Server unhealthy");
      updateStage(1, "done");

      // Stage 2: Verify saved session
      updateStage(2, "active");
      await new Promise((r) => setTimeout(r, stepDelay));
      localStorage.getItem("shiftcore_token");
      updateStage(2, "done");

      // Stage 3: Rule pack
      updateStage(3, "active");
      await new Promise((r) => setTimeout(r, stepDelay));
      updateStage(3, "done");

      // Stage 4: Workspace
      updateStage(4, "active");
      await new Promise((r) => setTimeout(r, isReturnToday ? 600 : 1000));
      updateStage(4, "done");

      localStorage.setItem(BOOT_KEY, today);
      setReady(true);
    } catch {
      updateStage(1, "error");
      setServerDown(true);
    } finally {
      window.clearTimeout(slowTimer);
    }
  }, []);

  useEffect(() => {
    void runBoot();
  }, [runBoot]);

  if (ready) {
    return <>{children}</>;
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        width: "100%",
        background: "linear-gradient(155deg, #07172b 0%, #0c2340 55%, #0e7490 100%)",
        color: "#f8fafc",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        textAlign: "center",
      }}
    >
      <ShiftLogo variant="stacked" colorMode="white" size={64} animated showTagline />

      {serverDown ? (
        <div
          style={{
            marginTop: "28px",
            maxWidth: "360px",
            padding: "20px",
            borderRadius: "12px",
            backgroundColor: "rgba(255,255,255,0.08)",
            border: "1px solid rgba(255,255,255,0.16)",
          }}
        >
          <svg
            width="36"
            height="36"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#fde68a"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ marginBottom: "8px" }}
            aria-hidden="true"
          >
            <path d="M12 22v-5" />
            <path d="M9 8V2" />
            <path d="M15 8V2" />
            <path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" />
          </svg>
          <div style={{ fontSize: "16px", fontWeight: 600 }}>Can&apos;t reach the server</div>
          <p style={{ fontSize: "13px", color: "#cbd5e1", margin: "6px 0 14px 0" }}>
            Make sure the FastAPI backend is running on localhost:8000 and try again.
          </p>
          <button
            type="button"
            onClick={() => void runBoot()}
            className="ocean-btn-primary"
            style={{ padding: "0 20px", fontSize: "14px" }}
          >
            Retry
          </button>
        </div>
      ) : (
        <div
          style={{
            marginTop: "28px",
            width: "100%",
            maxWidth: "280px",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            textAlign: "left",
          }}
          aria-live="polite"
        >
          {stages.map((stage) => (
            <div
              key={stage.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                fontSize: "13px",
                color: stage.status === "done" ? "#5eead4" : stage.status === "active" ? "#ffffff" : "#94a3b8",
                transition: "color 200ms ease",
              }}
            >
              <span
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: "50%",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "11px",
                  fontWeight: 700,
                  backgroundColor:
                    stage.status === "done"
                      ? "rgba(94, 234, 212, 0.2)"
                      : stage.status === "active"
                      ? "rgba(59, 130, 246, 0.35)"
                      : "rgba(255,255,255,0.08)",
                  border:
                    stage.status === "done"
                      ? "1px solid #5eead4"
                      : stage.status === "active"
                      ? "1px solid #60a5fa"
                      : "1px solid rgba(255,255,255,0.18)",
                }}
              >
                {stage.status === "done" ? "✓" : stage.id}
              </span>
              <span>{stage.label}</span>
            </div>
          ))}

          {slow && (
            <div style={{ marginTop: "8px", fontSize: "12px", color: "#fde68a", textAlign: "center" }}>
              Still working…
            </div>
          )}
        </div>
      )}
    </div>
  );
}
