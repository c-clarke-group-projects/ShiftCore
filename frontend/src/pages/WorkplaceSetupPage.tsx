import { type FormEvent, useEffect, useState } from "react";
import apiClient from "../api/client";

interface SiteConfig {
  id: number;
  name: string;
  timezone: string;
}

interface TemplateSummary {
  key: string;
  name: string;
  regime: string;
  description: string;
  shift_count: number;
  staff_count: number;
  skills: string[];
}

interface TemplateApplyResponse {
  template_key: string;
  template_name: string;
  regime: string;
  site_name: string;
  created_skills: number;
  created_shifts: number;
  created_staff: number;
  message: string;
}

export default function WorkplaceSetupPage() {
  const [siteName, setSiteName] = useState("Colombo Main Operations");
  const [timezone, setTimezone] = useState("Asia/Colombo");
  const [savingSite, setSavingSite] = useState(false);

  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [applyingKey, setApplyingKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    const loadInitial = async () => {
      try {
        const [siteRes, tplRes] = await Promise.all([
          apiClient.get<SiteConfig>("/templates/site/current"),
          apiClient.get<TemplateSummary[]>("/templates"),
        ]);
        setSiteName(siteRes.data.name);
        setTimezone(siteRes.data.timezone);
        setTemplates(tplRes.data);
      } catch {
        setBanner({
          type: "error",
          text: "Could not load workplace settings or industry templates. Ensure backend API is running.",
        });
      }
    };
    void loadInitial();
  }, []);

  const handleSaveSite = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSite(true);
    setBanner(null);
    try {
      const res = await apiClient.put<SiteConfig>("/templates/site/current", {
        name: siteName,
        timezone,
      });
      setSiteName(res.data.name);
      setTimezone(res.data.timezone);
      setBanner({
        type: "success",
        text: `Site configuration saved: ${res.data.name} (${res.data.timezone}).`,
      });
    } catch {
      setBanner({ type: "error", text: "Failed to save site configuration." });
    } finally {
      setSavingSite(false);
    }
  };

  const handleApplyTemplate = async (key: string) => {
    setApplyingKey(key);
    setBanner(null);
    try {
      const res = await apiClient.post<TemplateApplyResponse>(`/templates/${key}/apply`);
      setSiteName(res.data.site_name);
      setBanner({
        type: "success",
        text: `${res.data.message} Site updated to "${res.data.site_name}" (${res.data.regime}).`,
      });
    } catch {
      setBanner({ type: "error", text: `Failed to apply template '${key}'.` });
    } finally {
      setApplyingKey(null);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {banner && (
        <div
          style={{
            padding: "0.875rem 1rem",
            borderRadius: "0.5rem",
            backgroundColor: banner.type === "success" ? "#dcfce7" : "#fee2e2",
            color: banner.type === "success" ? "#166534" : "#991b1b",
            fontSize: "0.875rem",
            fontWeight: 600,
          }}
        >
          {banner.text}
        </div>
      )}

      {/* Site Configuration Card */}
      <section
        style={{
          backgroundColor: "var(--color-bg-surface)",
          border: "1px solid var(--color-border)",
          borderRadius: "0.75rem",
          padding: "1.5rem",
        }}
      >
        <h1 style={{ fontSize: "1.25rem", fontWeight: 700 }}>
          Workplace &amp; Statutory Site Setup
        </h1>
        <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", marginTop: "0.25rem" }}>
          Configure your operating facility and default timezone before seeding shifts or generating schedules.
        </p>

        <form
          onSubmit={handleSaveSite}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "1rem",
            alignItems: "end",
            marginTop: "1rem",
          }}
        >
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.3rem" }}>
              Facility / Site Name
            </label>
            <input
              type="text"
              required
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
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
              Timezone
            </label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              style={{
                width: "100%",
                padding: "0.5rem",
                borderRadius: "0.375rem",
                border: "1px solid var(--color-border)",
              }}
            >
              <option value="Asia/Colombo">Asia/Colombo (Sri Lanka Standard Time)</option>
              <option value="UTC">UTC</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={savingSite}
            style={{
              padding: "0.5625rem 1.25rem",
              borderRadius: "0.375rem",
              border: "none",
              backgroundColor: "var(--color-primary)",
              color: "#ffffff",
              fontWeight: 600,
              cursor: savingSite ? "wait" : "pointer",
            }}
          >
            {savingSite ? "Saving..." : "Save Workplace Settings"}
          </button>
        </form>
      </section>

      {/* Industry Template Picker */}
      <section
        style={{
          backgroundColor: "var(--color-bg-surface)",
          border: "1px solid var(--color-border)",
          borderRadius: "0.75rem",
          padding: "1.5rem",
        }}
      >
        <div style={{ marginBottom: "1rem" }}>
          <h2 style={{ fontSize: "1.125rem", fontWeight: 700 }}>
            Sri Lanka Industry Starter Templates
          </h2>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", marginTop: "0.2rem" }}>
            One-click seed compliant shift types, skill requirements, coverage quotas, and sample staff profiles.
          </p>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: "1rem",
          }}
        >
          {templates.map((tpl) => (
            <div
              key={tpl.key}
              style={{
                border: "1px solid var(--color-border)",
                borderRadius: "0.625rem",
                padding: "1.125rem",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "0.875rem",
                backgroundColor: "var(--color-bg-subtle)",
              }}
            >
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                  <span style={{ fontWeight: 700, fontSize: "0.95rem" }}>{tpl.name}</span>
                  <span
                    style={{
                      fontSize: "0.6875rem",
                      fontWeight: 700,
                      padding: "0.15rem 0.5rem",
                      borderRadius: "999px",
                      backgroundColor: tpl.regime === "factories_ordinance" ? "#fef3c7" : "#e0e7ff",
                      color: tpl.regime === "factories_ordinance" ? "#92400e" : "#3730a3",
                    }}
                  >
                    {tpl.regime === "factories_ordinance" ? "Factories Act" : "Shop & Office"}
                  </span>
                </div>

                <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", marginTop: "0.5rem", lineHeight: 1.45 }}>
                  {tpl.description}
                </p>

                <div style={{ display: "flex", gap: "0.75rem", marginTop: "0.75rem", fontSize: "0.75rem", fontWeight: 600 }}>
                  <span>{tpl.shift_count} Shift Types</span>
                  <span>•</span>
                  <span>{tpl.staff_count} Staff Seeded</span>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem", marginTop: "0.625rem" }}>
                  {tpl.skills.map((sk) => (
                    <span
                      key={sk}
                      style={{
                        fontSize: "0.6875rem",
                        backgroundColor: "var(--color-bg-surface)",
                        border: "1px solid var(--color-border)",
                        padding: "0.15rem 0.45rem",
                        borderRadius: "0.375rem",
                      }}
                    >
                      {sk}
                    </span>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={applyingKey !== null}
                onClick={() => void handleApplyTemplate(tpl.key)}
                style={{
                  width: "100%",
                  padding: "0.5rem 0.875rem",
                  borderRadius: "0.375rem",
                  border: "none",
                  backgroundColor: "var(--color-primary)",
                  color: "#ffffff",
                  fontSize: "0.8125rem",
                  fontWeight: 600,
                  cursor: applyingKey !== null ? "wait" : "pointer",
                }}
              >
                {applyingKey === tpl.key ? "Seeding Template..." : `Apply ${tpl.name}`}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
