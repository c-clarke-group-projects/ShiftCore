
import { useEffect, useState, type FormEvent } from "react";
import apiClient from "../api/client";
import "./MySchedulePage.css";

interface ScheduleShift {
  work_date: string;
  shift_type_id: number;
  net_minutes: number;
  is_night: boolean;
}

interface WeeklySchedule {
  week_start: string;
  week_end: string;
  weekly_hours: number;
  shifts: ScheduleShift[];
}

interface LeaveRequestCreate {
  start_date: string;
  end_date: string;
  request_type: "LEAVE" | "UNAVAILABILITY";
  reason: string;
}

export default function MySchedulePage() {
  const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [weekStart, setWeekStart] = useState(() => {
    const today = new Date();
    const monday = new Date(today);
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    return monday.toISOString().slice(0, 10);
  });

  const [request, setRequest] = useState<LeaveRequestCreate>({
    start_date: "",
    end_date: "",
    request_type: "LEAVE",
    reason: "",
  });

  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");

    apiClient
      .get<WeeklySchedule>("/my-schedule/week", {
        params: { week_start: weekStart },
      })
      .then((response) => {
        if (active) setSchedule(response.data);
      })
      .catch(() => {
        if (active) setError("Unable to load your published schedule.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [weekStart]);

  const submitRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage("");

    try {
      await apiClient.post("/leaves/", request);
      setMessage("Your request has been submitted successfully.");
      setRequest({
        start_date: "",
        end_date: "",
        request_type: "LEAVE",
        reason: "",
      });
    } catch {
      setMessage("Unable to submit your request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (value: string) =>
    new Date(`${value}T00:00:00`).toLocaleDateString("en-LK", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });

  const formatDuration = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return remainingMinutes
      ? `${hours}h ${remainingMinutes}m`
      : `${hours}h`;
  };

  return (
    <div className="my-schedule">
      <header className="schedule-header">
        <div>
          <span className="schedule-eyebrow">EMPLOYEE SELF-SERVICE</span>
          <h1>My Schedule</h1>
          <p>View your published shifts and manage availability requests.</p>
        </div>

        <div className="schedule-week-picker">
          <label htmlFor="week-start">Week starting</label>
          <input
            id="week-start"
            type="date"
            value={weekStart}
            onChange={(event) => setWeekStart(event.target.value)}
          />
        </div>
      </header>

      <section className="schedule-summary">
        <div className="schedule-stat">
          <span>Published shifts</span>
          <strong>{schedule?.shifts.length ?? 0}</strong>
        </div>
        <div className="schedule-stat">
          <span>Weekly hours</span>
          <strong>{(schedule?.weekly_hours ?? 0).toFixed(1)}h</strong>
        </div>
      </section>

      <section className="schedule-section">
        <div className="schedule-section-heading">
          <div>
            <h2>Weekly shifts</h2>
            <p>Your assigned and published work schedule.</p>
          </div>
        </div>

        {loading ? (
          <div className="schedule-empty">Loading your schedule...</div>
        ) : error ? (
          <div className="schedule-error">{error}</div>
        ) : schedule?.shifts.length ? (
          <div className="schedule-shift-list">
            {schedule.shifts.map((shift, index) => (
              <article
                className="schedule-shift-card"
                key={`${shift.work_date}-${shift.shift_type_id}-${index}`}
              >
                <div className="schedule-shift-date">
                  <strong>{formatDate(shift.work_date)}</strong>
                </div>

                <div className="schedule-shift-details">
                  <h3>
                    {shift.is_night ? "Night shift" : "Assigned shift"}
                  </h3>
                  <p>
                    Shift type #{shift.shift_type_id}
                  </p>
                  <span>{formatDuration(shift.net_minutes)}</span>
                </div>

                <span className="schedule-published">Published</span>
              </article>
            ))}
          </div>
        ) : (
          <div className="schedule-empty">
            <h3>No published shifts</h3>
            <p>There are no published shifts assigned to you this week.</p>
          </div>
        )}
      </section>

      <section className="schedule-section leave-section">
        <div className="schedule-section-heading">
          <div>
            <h2>Leave & availability request</h2>
            <p>Submit a leave or unavailability request to management.</p>
          </div>
        </div>

        <form className="schedule-request-form" onSubmit={submitRequest}>
          <div className="schedule-form-grid">
            <div className="schedule-field">
              <label htmlFor="request-type">Request type</label>
              <select
                id="request-type"
                value={request.request_type}
                onChange={(event) =>
                  setRequest({
                    ...request,
                    request_type: event.target.value as
                      | "LEAVE"
                      | "UNAVAILABILITY",
                  })
                }
              >
                <option value="LEAVE">Leave</option>
                <option value="UNAVAILABILITY">Unavailability</option>
              </select>
            </div>

            <div className="schedule-field">
              <label htmlFor="start-date">Start date</label>
              <input
                id="start-date"
                type="date"
                required
                value={request.start_date}
                onChange={(event) =>
                  setRequest({ ...request, start_date: event.target.value })
                }
              />
            </div>

            <div className="schedule-field">
              <label htmlFor="end-date">End date</label>
              <input
                id="end-date"
                type="date"
                min={request.start_date || undefined}
                required
                value={request.end_date}
                onChange={(event) =>
                  setRequest({ ...request, end_date: event.target.value })
                }
              />
            </div>
          </div>

          <div className="schedule-field">
            <label htmlFor="request-reason">Reason</label>
            <textarea
              id="request-reason"
              rows={3}
              required
              placeholder="Enter the reason for your request..."
              value={request.reason}
              onChange={(event) =>
                setRequest({ ...request, reason: event.target.value })
              }
            />
          </div>

          {message && (
            <div className="schedule-message" role="status">
              {message}
            </div>
          )}

          <button
            className="schedule-submit"
            type="submit"
            disabled={submitting}
          >
            {submitting ? "Submitting..." : "Submit request"}
          </button>
        </form>
      </section>
    </div>
  );
}
