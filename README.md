### 1. Copy & Paste This Into `README.md`

# ShiftCore — Constraint-Based Workforce Shift Scheduling & Statutory Compliance Engine

**ShiftCore** is an automated workforce shift scheduling, compliance validation, and minimal-disruption roster repair platform designed for the Sri Lankan labour market. Powered by **Google OR-Tools (CP-SAT)** and **FastAPI**, ShiftCore generates legally compliant, fair and cost-aware staff rosters while enforcing Sri Lankan statutory labour regulations (**Shop & Office Employees Act** and **Factories Ordinance**).

## Key Features

### Completed (Sprint 1)
* **Sri Lankan Labour-Law Rule Pack (`SL-2026-v1`):**
  * **Dual Statutory Regimes:** Enforces distinct rules for **Shop & Office Employees Act** (45 hrs/week regular cap) and **Factories Ordinance** (48 hrs/week regular cap).
  * **Hard Statutory Guardrails:** Validates daily work limits (max 8h regular / 12h gross spread-over), mandatory 30-minute meal breaks (>4h shifts), minimum 11-hour inter-shift rest (`SL-HC-06`), mandatory 1 full rest day per 7-day cycle (`SL-HC-04`), and night-work rules (`SL-HC-07`).
  * **Shift Creation Enforcement:** Rejects non-compliant shift definitions at creation/update time (`HTTP 422`) with exact statutory rule citations.
* **OR-Tools CP-SAT Roster Optimization Engine:**
  * Generates conflict-free 7-, 14-, and 28-day rosters satisfying headcount coverage (`HC-2`), required role/skill quotas (`HC-3`), one-shift-per-day limits (`HC-1`), weekly hour caps, and inter-shift rest windows.
* **Interactive Roster Planner UI & Shift Management:**
  * Matrix Grid View (with `OFF` day indicators and weekly hour totals), List View, shift filtering, live `SL-2026-v1` compliance meter, one-click Sri Lankan shift presets, and CSV export.
* **Role-Based Access Control (RBAC) & CI/CD:**
  * JWT authentication supporting `admin`, `supervisor`, and `staff` roles, backed by automated GitHub Actions CI (`Ruff`, `PyTest`, and `Vite` production builds).

### In Progress & Upcoming (Sprints 2 & 3)
* **Assignment Lock & Manual Override (`SC-213`):** Pin critical assignments before generation/repair and validate manual overrides against `SL-2026-v1`.
* **Minimal-Disruption Roster Repair (`SC-204`, `SC-208`):** Re-solve schedules when an employee is marked absent using perturbation penalties to preserve unchanged shifts with visual diff highlights.
* **Leave Blocking & Overtime/Poya Cost Engine (`SC-203`, `SC-206`):** Hard date-blocking for approved leave/unavailability and statutory overtime (`1.5x`), weekly holiday (`2.0x`), and Poya Day cost estimation.
* **Smart Infeasibility Diagnostics & Peer Shift Swaps (`SC-302`, `SC-303`, `SC-305`):** Assumption-literal conflict explanations with one-click auto-fix suggestions and compliance-checked peer shift swaps.
* **Executive Analytics, Audit Trail & Compliance Reports (`SC-304`, `SC-307`):** Fairness score tracking, immutable audit logging, and downloadable PDF/Excel schedules.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | Python 3.11+, FastAPI, SQLAlchemy 2.0, Alembic, PostgreSQL / SQLite |
| **Optimization Solver** | Google OR-Tools (`cp_model` CP-SAT Solver) |
| **Frontend** | React 18, TypeScript, Vite, React Router, Axios |
| **Testing & Quality** | PyTest, Ruff Linter, GitHub Actions CI |
| **Containerization** | Docker & Docker Compose |

---

## Repository Structure

```text
ShiftCore/
├── .github/workflows/       # GitHub Actions CI pipeline (Ruff, PyTest, Frontend Build)
├── backend/
│   ├── app/
│   │   ├── api/             # FastAPI route handlers (auth, staff, shift_types, compliance, roster)
│   │   ├── models/          # SQLAlchemy ORM models
│   │   ├── rules/           # Sri Lankan statutory rule pack (sri_lanka_2026_v1.json & loader.py)
│   │   ├── schemas/         # Pydantic request/response schemas
│   │   └── main.py          # FastAPI application entrypoint
│   ├── tests/               # PyTest unit & integration test suites
│   └── requirements.txt     # Python dependencies
├── docs/                    # Architecture, UI Design System, QA Test Plan & Labour-Law Rule Pack specs
├── frontend/
│   ├── src/
│   │   ├── api/             # Axios API client & endpoint wrappers
│   │   ├── components/      # Shared UI components & AppShell layout
│   │   ├── pages/           # Login, StaffManagement, ShiftCoverage, RosterPage, Dashboard
│   │   └── App.tsx          # Frontend router configuration
│   └── package.json         # Node dependencies & build scripts
└── docker-compose.yml       # Multi-container orchestration (Backend, Frontend, PostgreSQL)

## Getting Started

### Prerequisites

* **Python** 3.11+
* **Node.js** 18+ and **npm**
* **Docker & Docker Compose** (optional, for containerized execution)

### 1. Run with Docker Compose (Recommended)

```bash
git clone [https://github.com/c-clarke-group-projects/ShiftCore.git](https://github.com/c-clarke-group-projects/ShiftCore.git)
cd ShiftCore
docker compose up --build

* **Frontend UI:** `http://localhost:5173`
* **Backend API Docs (Swagger):** `http://localhost:8000/docs`

### 2. Local Development Setup

#### Backend (FastAPI + OR-Tools)

```bash
cd backend
python -m venv .venv

# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

#### Frontend (React + TypeScript + Vite)

cd frontend
npm install
npm run dev


## Running Tests & Linting

# Backend Linting & Unit Tests
cd backend
ruff check app --select E9,F63,F7,F82
python -m pytest -v

# Frontend Type-Check & Production Build
cd frontend
npm run build

## Git & Agile Workflow Guidelines

* **Branching Strategy:**
* `main` — Production-ready release branch.
* `develop` — Active integration branch for completed Sprint features.
* `feature/SC-xxx-short-description` — Individual feature branches created from `develop` (one owner per subtask).

* **Commit Convention:** Use clear, scoped messages referencing the Jira ticket ID (e.g., `feat(SC-213): add assignment lock and SL-2026-v1 override validation`).
* **Pull Requests:** All PRs target `develop` and must pass GitHub Actions CI (`Ruff`, `PyTest` and `npm run build`) before merging.

## Project Team & Scrum Master Rotation

| Member | Primary Focus Areas | Scrum Master Role |
| --- | --- | --- |
| **Isiwara** | System Architecture, CP-SAT Solver Engine, Minimal-Disruption Repair, Infeasibility Explainer, Integration | **Sprint 1** (`16 Nov – 08 Dec`) |
| **Keshan** | UI Design System (`AppShell`), Workplace Setup, Industry Templates, Executive Dashboard, UI Audits | **Sprint 2** (`09 Dec – 12 Dec`) |
| **Dulanjana** | GitHub Governance, JWT Auth/RBAC, Leave & Unavailability Blocking, Background Solver Jobs, Audit Logs & PDF Reports | **Sprint 3** (`13 Dec – 16 Dec`) & Final Demo |
| **Sasmitha** | Database ERD/Models, Alembic Migrations, Shift/Coverage APIs, Roster Persistence/Versioning, Peer Shift Swaps | — |
| **Sujithkumar** | CI/CD Pipelines, QA Test Plans, Sri Lankan Labour-Law Rule Verification, Overtime/Poya Cost Engine, 150-Staff Stress Tests | — |
| **Chamoth** | React/TS Scaffolding, Leave Request UI, Staff Self-Service & 360px Mobile Portal, Notifications, User Manuals | — |
| **Dilisha** | UI Wireframes, Shift Coverage UI, Independent Roster Validator, Absent/Repair Modal UI, Diagnostics Drawer UI | — |

## License & Academic Context

Developed as a collaborative Software Engineering & AI Optimization project (`c-clarke-group-projects/ShiftCore`). Every team member maintains end-to-end architectural and code literacy across all modules.

### 2. Commands to Save & Push `README.md` to Git

Run these commands in your VS Code PowerShell terminal inside the `ShiftCore` root folder:

```powershell
# 1. Switch to develop and create a quick docs branch
git checkout develop
git pull origin develop
git checkout -b docs/update-project-readme
