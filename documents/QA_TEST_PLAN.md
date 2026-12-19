# ShiftCore Quality Assurance Test Plan & Test-Case Template (`SC-110`)

## 1. Objective & Scope
This test plan defines the verification strategy for **ShiftCore** across Sprint 1 and Sprint 2 deliverables:
- **Backend REST APIs:** Authentication, Role-Based Access Control (`admin`, `supervisor`, `staff`), Staff, Skills, Contracts, Shift Types, and Coverage Requirements.
- **CP-SAT Scheduling Engine:** Hard constraints (`HC-1` through `HC-7`), Sri Lankan statutory labour-law rules, and infeasibility detection.
- **Frontend Web Application:** Authentication flows, workplace setup templates, staff management, shift/coverage configuration, and responsive layout behaviour.

## 2. Test Levels & Tooling
1. **Unit & API Integration Tests (`pytest` + FastAPI `TestClient`):** Executed locally and automatically on every Pull Request via `.github/workflows/ci.yml` against an isolated SQLite/PostgreSQL test database.
2. **Solver Constraint Verification (`pytest` + `ortools`):** Deterministic scenario tests validating feasible assignments and `INFEASIBLE` status proofs on constraint violations.
3. **Frontend Type & Build Checks (`tsc` + `vite build`):** Static type safety and bundle integrity checks in CI, paired with manual end-to-end browser verification.

## 3. Entry & Exit Criteria
- **Entry Criteria:** Feature branch created off `develop`, database migrations applied cleanly, and endpoint/component contracts defined.
- **Exit Criteria:** 100% pass rate on automated `pytest` suites, zero TypeScript compilation errors, and verified CRUD persistence before merging PRs into `develop`.

## 4. Standardized Test-Case Template

| Field | Description |
| :--- | :--- |
| **Test Case ID** | Unique identifier (e.g., `TC-AUTH-001`, `TC-HC-003`) |
| **Module / Jira Ref** | Target component and linked Jira key (e.g., `Auth API / SC-111`) |
| **Priority** | `Critical` / `High` / `Medium` / `Low` |
| **Preconditions** | Required database state, user role, or seed records |
| **Test Steps** | Numbered API request or UI interaction steps |
| **Input Data** | Exact JSON payload, headers, or form values |
| **Expected Result** | Expected HTTP status code, response schema, solver status, or UI state |
| **Actual Result** | Observed outcome during test execution |
| **Status** | `PASS` / `FAIL` / `BLOCKED` |

## 5. Baseline Sprint 1 Test Matrix

| Test Case ID | Module / Ref | Scenario | Expected Result |
| :--- | :--- | :--- | :--- |
| `TC-AUTH-001` | Auth (`SC-111`) | Register & login with valid credentials | `200 OK` with signed JWT `access_token` and user role |
| `TC-AUTH-002` | RBAC (`SC-111`) | `staff` role attempts `POST /api/shift-types` | `403 Forbidden` |
| `TC-CRUD-001` | Staff (`SC-113`) | Create staff member, attach skill & contract | `201 Created` and persisted relational records |
| `TC-CRUD-002` | Shifts (`SC-114`) | Create night shift (`22:00`–`06:00`) & coverage | `201 Created`; duplicate coverage returns `409 Conflict` |
| `TC-HC-001` | Solver (`SC-106`) | Assign single shift per day & meet headcount | Solver returns `OPTIMAL` / `FEASIBLE` |
| `TC-HC-002` | Solver (`SC-106`) | Violate 11-hour rest or approved leave | Solver blocks assignment or returns `INFEASIBLE` |