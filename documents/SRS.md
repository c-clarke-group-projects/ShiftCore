# 3. Software Requirements Specification (SRS)

**System Name:** ShiftCore — Constraint-Based Shift Scheduling and Roster Repair System with Sri Lankan Labour Rule Compliance  
**Document Version:** 1.0  
**Date:** 2026-12-19  
**Rule Pack Reference:** `SL-2026-v1` (Jurisdiction: Sri Lanka / `LK`, effective `2026-01-01`)  
**Status:** Baseline Specification (Aligned with Proposed & Implemented System Architecture)

---

## Table of Contents

1. [Introduction and Project Purpose](#1-introduction-and-project-purpose)
2. [Main System Functionalities](#2-main-system-functionalities)
3. [User Roles and Permissions](#3-user-roles-and-permissions)
4. [Functional Requirements](#4-functional-requirements)
5. [Non-Functional Requirements](#5-non-functional-requirements)
6. [System Constraints and Assumptions](#6-system-constraints-and-assumptions)
7. [Appendix A: Statutory Rule Pack Summary (`SL-2026-v1`)](#appendix-a-statutory-rule-pack-summary-sl-2026-v1)
8. [Appendix B: Key API Module Overview](#appendix-b-key-api-module-overview)

---

## 1. Introduction and Project Purpose

### 1.1 Purpose
This Software Requirements Specification (SRS) defines the functional, non-functional, security, compliance, and operational requirements for **ShiftCore**, a full-stack, constraint-based workforce shift scheduling and roster repair web application. It serves as the authoritative reference for developers, QA engineers, project supervisors, Scrum stakeholders, and compliance reviewers throughout design, implementation, testing, and evaluation.

### 1.2 Project Overview & Problem Statement
Manual spreadsheet-based shift rostering in shift-intensive Sri Lankan industries (such as apparel manufacturing, hospitality, and retail) is time-consuming, error-prone, and frequently results in:
- Accidental breaches of statutory daily/weekly working-hour limits, meal breaks, rest windows, or night-work rules.
- Unfair allocation of night shifts, weekend shifts, and overtime across employees.
- Last-minute scheduling disruptions caused by sick leave, annual leave, or sudden absences that force managers to rebuild entire rosters from scratch.
- Poor visibility into overtime, weekly holiday (Sunday), and Poya Day payroll costs prior to publishing a roster.
- Lack of audit trails when shifts are manually overridden or republished.

### 1.3 Project Purpose & Objectives
ShiftCore addresses these challenges by automating roster creation and repair using **Google OR-Tools CP-SAT** constraint programming, grounded in a **versioned Sri Lankan labour-law rule pack (`SL-2026-v1`)**. Specifically, the system aims to:
1. **Automate compliant rostering:** Generate optimal or feasible multi-day rosters (1–31 days) that strictly enforce hard legal, contract, coverage, skill, and leave constraints.
2. **Enable minimal-disruption repair:** Re-solve existing rosters when absences occur while minimizing changes to unaffected assignments and respecting locked shifts.
3. **Ensure fairness and transparency:** Balance night shifts, weekend duties, and overtime hours while honoring employee preferences through configurable optimization weights.
4. **Provide explainable diagnostics:** Surface structured root-cause findings and actionable remediation suggestions whenever a roster cannot be solved (`INFEASIBLE`).
5. **Independently audit compliance:** Re-verify generated, edited, or saved rosters using a standalone validator implemented separately from the CP-SAT solver.
6. **Estimate payroll costs:** Compute regular, overtime, weekly holiday (Sunday), Poya/public holiday, and night-shift allowance estimates in Sri Lankan Rupees (`LKR`).
7. **Support governance and distribution:** Persist immutable roster versions, manage draft-to-published workflows, and export schedules to styled Excel (`.xlsx`) and PDF (`.pdf`) formats.

### 1.4 System Scope
- **In Scope:**
  - Web-based SPA built with React 19, TypeScript, and Vite.
  - RESTful API built with Python 3, FastAPI, SQLAlchemy 2.0, and Alembic.
  - Persistent relational database (PostgreSQL 16 for containerized/production deployments; SQLite fallback for local development/testing).
  - CP-SAT solver engine (synchronous and background job execution) supporting dated horizons, overnight shifts, historical assignment continuity, and rolling rest windows.
  - Configurable Sri Lankan statutory rule packs covering the *Shop and Office Employees Act, No. 19 of 1954* (`shop_and_office`) and *Factories Ordinance, No. 45 of 1942* (`factories_ordinance`).
  - Industry starter templates (Apparel Factory, Hotel & Resort Operations, Supermarket Retail Branch).
  - Leave/medical/unavailability management, shift locking, manual override with real-time statutory validation, minimal-disruption repair, independent compliance auditing, fairness/cost analytics, versioning, and `.xlsx`/`.pdf` exports.
- **Out of Scope (Current Release):**
  - Biometric/time-attendance clock-in hardware integration.
  - Full statutory payroll processing (EPF/ETF deductions, PAYE/APIT tax filing, payslip generation, bank transfers).
  - Native iOS/Android mobile apps (responsive web UI only).
  - Automated multi-channel push/SMS/WhatsApp shift notifications.
  - Multi-tenant SaaS billing and subscription management.

### 1.5 Target Users & Industry Domains
- **Apparel & Manufacturing (`factories_ordinance`):** e.g., BOI export garment production lines with Line Supervisors, Machine Operators, and QC Inspectors.
- **Hospitality (`shop_and_office`):** e.g., 24/7 hotels and resorts requiring Morning Reception, Evening Hospitality, and overnight Night Audit shifts.
- **Retail & Supermarkets (`shop_and_office`):** e.g., multi-shift branches requiring POS Cashiers, Inventory/Floor Associates, and Branch Supervisors.

### 1.6 Definitions, Acronyms, and Abbreviations

| Term / Acronym | Definition |
| --- | --- |
| **CP-SAT** | Constraint Programming – Satisfiability solver provided by Google OR-Tools. |
| **Hard Constraint (`HC-*`, `SL-HC-*`)** | A mandatory rule that must never be violated in any feasible roster or accepted override. |
| **Soft Constraint** | A preference or fairness goal optimized via weighted terms in the solver objective function. |
| **LKR** | Sri Lankan Rupee, the currency used for payroll cost estimates. |
| **Poya Day** | Full-moon public holiday in Sri Lanka subject to statutory holiday work provisions. |
| **RBAC** | Role-Based Access Control restricting system operations based on assigned user roles. |
| **Regime** | The applicable Sri Lankan statutory framework (`shop_and_office` or `factories_ordinance`). |
| **Rule Pack** | Versioned JSON specification encoding statutory limits and multipliers (currently `SL-2026-v1`). |
| **Spread-Over** | Total elapsed gross duration of a shift from start time to end time, inclusive of breaks. |
| **Minimal-Disruption Repair** | Re-optimization that preserves as many prior assignments as possible after an absence or change. |

### 1.7 Statutory References
1. *Shop and Office Employees (Regulation of Employment and Remuneration) Act, No. 19 of 1954* (Sri Lanka).
2. *Factories Ordinance, No. 45 of 1942* (Sri Lanka).

---

## 2. Main System Functionalities

ShiftCore is organized into eight core functional areas accessible through a grouped navigation shell (**Plan**, **Operate**, **Insights**):

1. **Workplace Setup & Industry Template Seeding (`/workplace`)**
   - Configure the primary operational site name and timezone (default `Asia/Colombo`).
   - Seed ready-to-run industry templates (`apparel_factory`, `hotel`, `supermarket`) including site details, skills, compliant shift types, coverage/skill quotas, employee rosters, contracts, and skill assignments.
2. **Staff, Skills & Contract Management (`/staff`)**
   - Maintain employee profiles (employee code, full name, email, role title, site assignment, hourly rate in LKR, active status).
   - Define organizational skills and link skills to employees.
   - Configure per-employee employment contracts (contract type, maximum weekly hours, minimum rest hours).
3. **Shift Types & Coverage Configuration (`/shifts`)**
   - Define day, evening, and overnight shift definitions with start/end times, unpaid meal/rest break duration, and night-shift flag.
   - Validate every created or modified shift against `SL-2026-v1` rules (daily net cap, 12-hour spread-over, minimum meal break).
   - Define default headcount (`required_staff`) and skill-specific minima (`skill_requirements`) per shift type, plus dated overrides in the core solver model.
4. **Leave, Medical & Unavailability Management (`/leaves`)**
   - Record annual leave, medical leave, and unavailability blocks for employees.
   - Support pending → approved/rejected approval workflows (with automatic approval option for supervisor-entered unavailability).
   - Automatically feed approved blocks into the CP-SAT solver, repair engine, and independent auditor.
5. **Automated Roster Generation & Optimization (`/roster`)**
   - Generate optimal or feasible schedules for 1–31 consecutive calendar days under either statutory regime.
   - Support synchronous execution or asynchronous background solver jobs with configurable time limits.
   - Optimize multi-objective fairness across night shifts, weekend shifts, overtime spread, and staff preferences using tunable weights.
   - Lock specific employee-date-shift assignments so subsequent solves cannot alter them.
6. **Manual Override, Minimal-Disruption Repair & Explainable Diagnostics (`/roster`)**
   - Manually assign, reassign, clear, or lock individual shifts with immediate statutory validation (blocking hard-rule breaches with HTTP `422` and issuing non-blocking coverage warnings).
   - Repair existing rosters following staff absences while minimizing reassignment churn and tagging each assignment as `UNCHANGED`, `REASSIGNED`, or `ADDED`.
   - Produce structured root-cause diagnostics (`rule_code`, `severity`, `affected_date`, `shift_name`, `deficit_count`, `summary`, `suggested_action`) when a roster is `INFEASIBLE`.
7. **Independent Compliance Audit, Versioning & Export (`/roster`, `/analytics`)**
   - Execute a standalone compliance audit decoupled from CP-SAT to verify every constraint and cross-check approved leaves and coverage.
   - Save immutable roster snapshots as numbered versions (`v1`, `v2`, …) with solver status, fairness score, notes, and publish metadata.
   - Publish a selected version (automatically unpublishing sibling versions of the same roster).
   - Download formatted Excel (`.xlsx` with Schedule Matrix and Assignments Log sheets) and landscape A4 PDF schedule reports.
8. **Operations Dashboard & Fairness/Cost Analytics (`/`, `/analytics`)**
   - Display executive KPIs (active staff count, compliance status, regular/overtime hours, estimated LKR payroll cost, fairness score ring, compliance health ring).
   - Provide per-employee breakdowns of total/night/weekend shifts, regular/overtime/weekly holiday/Poya hours, and LKR cost.
   - Provide a recent version history compliance audit table.
   - Include productivity features: light/dark theme toggle, collapsible sidebar, live API health/latency badge, and `Ctrl+K` / `Cmd+K` command palette.

---

## 3. User Roles and Permissions

ShiftCore defines **three user roles** (`UserRole` enum: `admin`, `supervisor`, `staff`).

### 3.1 Role Definitions

| Role | Description | Primary Responsibilities |
| --- | --- | --- |
| **Administrator (`admin`)** | Full system owner with unrestricted configuration and governance access. | Manage workplace/site settings, seed industry templates, manage user accounts and RBAC policies, configure statutory rule packs/regimes, manage all staff/contracts/shifts, approve leaves, generate/repair/publish rosters, run audits, view full payroll cost analytics, and export reports. |
| **Supervisor / Scheduler (`supervisor`)** | Operational manager responsible for day-to-day workforce planning and compliance. | Manage assigned staff details/skills (read/update), configure shift coverage, record unavailability, approve/reject leave requests, generate/repair rosters, lock and manually override shifts, run independent audits, save/publish roster versions, export `.xlsx`/`.pdf`, and view fairness/cost analytics. |
| **Staff Member (`staff`)** | End-user employee scheduled on shifts. | Authenticate into the portal, view their own published roster assignments and upcoming shifts, view their personal hours/night/weekend summary, submit shift preferences or avoid-dates, and submit/view/cancel their own pending leave requests. Cannot view other employees' hourly rates/payroll or modify rosters. |

### 3.2 Role-Based Permission Matrix

> **Legend:** `Full` = Create/Read/Update/Delete · `R/U` = Read & Update · `Own` = Restricted to own records only · `Read` = View only · `—` = Denied

| Capability / Module | `admin` | `supervisor` | `staff` |
| --- | :---: | :---: | :---: |
| Authentication (Login / Logout) | Full | Full | Full |
| Workplace Site Settings (`GET/PUT /api/templates/site/current`) | Full | Read | — |
| Industry Template Seeding (`POST /api/templates/{key}/apply`) | Full | — | — |
| User Account & Role Management | Full | — | — |
| Staff Profiles & Hourly Rates (`/api/staff`) | Full | Read | Own (excl. edits) |
| Skills & Staff Skill Assignment (`/api/skills`, `/api/staff/{id}/skills`) | Full | R/U | Read (Own) |
| Employment Contracts (`/api/staff/{id}/contract`) | Full | Read | Read (Own) |
| Shift Types & Coverage Requirements (`/api/shift-types`, `/api/coverage-requirements`) | Full | R/U | Read |
| View Rule Pack & Statutory Regimes (`/compliance/rule-pack`, `/compliance/regimes/{regime}`) | Read | Read | Read |
| Shift Compliance Validation (`/compliance/validate-shift`) | Full | Full | — |
| Submit Leave / Medical Request (`POST /api/leaves`) | Full | Full | Own |
| Enter Auto-Approved Unavailability | Full | Full | — |
| Approve / Reject Leave Requests (`PATCH /api/leaves/{id}/decision`) | Full | Full | — |
| View Leave Requests (`GET /api/leaves`) | All | All | Own |
| Delete Leave Request (`DELETE /api/leaves/{id}`) | Full | Full | Own (Pending) |
| Generate Roster / Async Solver Jobs (`/api/rosters/generate`, `/api/rosters/jobs`) | Full | Full | — |
| Manual Override & Shift Locking (`/api/rosters/assignments/override`) | Full | Full | — |
| Minimal-Disruption Roster Repair (`/api/rosters/repair`) | Full | Full | — |
| Independent Compliance Audit (`/compliance/validate-roster`) | Full | Full | — |
| Save Roster Versions (`POST /api/rosters/versions`) | Full | Full | — |
| Publish Roster Version (`POST /api/rosters/versions/{id}/publish`) | Full | Full | — |
| View Published Roster | All | All | Own / Team |
| Export Roster (`.xlsx` / `.pdf`) | Full | Full | Read (Published) |
| Cost Estimation & Analytics Dashboard (`/compliance/cost-estimate`, `/api/analytics/summary`) | Full | Full | — |

> **Implementation Status Note:** The target production architecture enforces server-side **JWT + bcrypt RBAC** across all routes per the matrix above. In the current development baseline, `/auth/login` provides a single demo admin sign-in (`admin@shiftcore.lk`) and backend route-level authorization middleware is scheduled to replace the placeholder hashing/token flow prior to production release.

---

## 4. Functional Requirements

Requirements are tagged by priority using **MoSCoW** (`Must`, `Should`, `Could`).

### 4.1 Authentication & Access Control (`FR-AUTH`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-AUTH-01** | The system shall authenticate users using email and password credentials via `POST /api/auth/login` (and `/auth/login` alias) and return a bearer access token plus user profile (`id`, `full_name`, `email`, `role`). | Must |
| **FR-AUTH-02** | Unauthenticated requests to protected frontend routes shall redirect to `/login`. | Must |
| **FR-AUTH-03** | The system shall allow users to log out, clearing client-side session tokens and user state. | Must |
| **FR-AUTH-04** | *(Target Production)* Passwords shall be hashed using a strong adaptive algorithm (e.g., bcrypt/Argon2), and all API endpoints except `/health` and `/auth/login` shall enforce signed JWT validation and role checks server-side. | Must |

### 4.2 Workplace Setup & Industry Templates (`FR-SITE`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-SITE-01** | The system shall allow retrieving and updating the active site's name and timezone (default: `Asia/Colombo`). | Must |
| **FR-SITE-02** | The system shall list available industry templates (`apparel_factory`, `hotel`, `supermarket`) including regime, description, shift count, staff count, and required skills. | Should |
| **FR-SITE-03** | Applying an industry template shall idempotently seed the site, skills, compliant shift types, coverage/skill requirements, staff records, contracts, and skill mappings in a single transaction, returning counts of newly created records. | Should |

### 4.3 Staff, Skills & Contract Management (`FR-STAFF`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-STAFF-01** | The system shall support CRUD operations for staff profiles containing `employee_code` (unique), `full_name`, `email` (unique), `role_title`, `site_id`, `hourly_rate` (LKR), and `is_active`. | Must |
| **FR-STAFF-02** | The system shall allow creating and listing unique organizational skills (e.g., `POS Cashier`, `Front Desk`, `Quality Control`). | Must |
| **FR-STAFF-03** | The system shall allow assigning skills to staff members (preventing duplicate employee-skill pairs via database uniqueness constraint). | Must |
| **FR-STAFF-04** | The system shall support creating and updating a 1:1 employment contract per staff member specifying `contract_type` (default `full_time`), `max_weekly_hours` (default `45`), and `min_rest_hours` (default `11`). | Must |
| **FR-STAFF-05** | Only active staff (`is_active = true`) shall be eligible for automated roster generation, repair, and manual overrides. | Must |
| **FR-STAFF-06** | The system shall support filtering staff lists by operational site (`site_id`). | Should |

### 4.4 Shift Types & Coverage Requirements (`FR-SHIFT`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-SHIFT-01** | The system shall support CRUD operations for shift types (`name`, `start_time`, `end_time`, `break_minutes`, `is_night`). Shift start and end times must differ; end times earlier than start times represent overnight shifts crossing midnight. | Must |
| **FR-SHIFT-02** | Creating or updating a shift type shall validate it against the active `SL-2026-v1` regime rules and reject non-compliant definitions with HTTP `422` and explicit violation details. | Must |
| **FR-SHIFT-03** | The system shall support CRUD operations for a 1:1 `CoverageRequirement` per shift type specifying default minimum headcount (`required_staff >= 0`). | Must |
| **FR-SHIFT-04** | The system shall support CRUD operations for `SkillRequirement` entries under a coverage requirement specifying `skill_name` and `required_count > 0` (unique per coverage requirement and skill name). | Must |
| **FR-SHIFT-05** | The core CP-SAT solver engine shall support date-specific coverage overrides (`coverage[(date, shift_code)]`) that replace default staffing and skill minima for a specific dated shift. | Must |

### 4.5 Leave, Medical & Unavailability Management (`FR-LEAVE`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-LEAVE-01** | The system shall allow creating leave requests of type `annual`, `medical`, or `unavailability` with `staff_id`, `start_date`, `end_date` (`end_date >= start_date`), and optional `reason`. | Must |
| **FR-LEAVE-02** | Standard `annual` and `medical` requests shall initialize with status `pending`; `unavailability` entries or requests with `auto_approve = true` shall initialize as `approved`. | Must |
| **FR-LEAVE-03** | Authorized users shall be able to approve or reject leave requests (`PATCH /api/leaves/{id}/decision`) with an optional decision note/reason. | Must |
| **FR-LEAVE-04** | The system shall allow listing leave requests filtered by `staff_id` and/or `status`, and deleting leave records. | Must |
| **FR-LEAVE-05** | All `approved` leave/medical/unavailability entries overlapping the roster window shall automatically block assignment of the affected employee on those dates in generation, repair, and compliance auditing. | Must |

### 4.6 Sri Lankan Labour-Law Rule Pack & Compliance (`FR-COMP`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-COMP-01** | The system shall load statutory rules from versioned JSON rule packs (default `SL-2026-v1`) supporting `shop_and_office` and `factories_ordinance` regimes, and expose them via `GET /compliance/rule-pack` and `GET /compliance/regimes/{regime}`. | Must |
| **FR-COMP-02** | The system shall validate individual shift configurations via `POST /compliance/validate-shift` against daily net work cap (`SL-HC-01`), 12-hour gross spread-over (`SL-HC-01`), minimum meal/rest break for shifts over 4 hours (`SL-HC-05`), minor night-work prohibition (`SL-HC-08`), and written night-work consent (`SL-HC-07`). | Must |
| **FR-COMP-03** | Each generated roster, repaired roster, audit report, and saved version shall record the exact `rule_pack_version` and `regime` applied. | Must |
| **FR-COMP-04** | The system shall enforce the following hard constraints across CP-SAT roster generation and repair: | Must |

| Constraint Code | Description |
| --- | --- |
| **HC-1** | Maximum one shift start per employee per calendar day. |
| **HC-2** | Minimum required headcount (`required_staff`) met for every scheduled shift/date. |
| **HC-3** | Minimum qualified skill counts (`skill_requirements`) met per shift/date (one employee may satisfy multiple skill minima if certified in each). |
| **LEAVE-HC-01** | Zero assignments on dates covered by approved leave, medical leave, or unavailability. |
| **SL-LOCK-01** | Locked assignments must remain fixed; locking an employee who is absent/on approved leave triggers an immediate `INFEASIBLE` conflict diagnostic. |
| **SL-HC-01** | Net daily working duration must not exceed statutory daily regular maximum (480 min) and gross spread-over must not exceed 720 min (12 hours). |
| **SL-HC-02 / SL-HC-03** | Total weekly worked minutes (regular + overtime) must not exceed the minimum of statutory cap and employee contract cap (regular cap + 720 min OT). |
| **SL-HC-04** | Minimum 1 full rest day per 7-day rolling/calendar week (at most 6 worked days per 7-day week). In the core calendar model, overnight shifts prevent their ending calendar date from counting as a full midnight-to-midnight rest day. |
| **SL-HC-05** | Mandatory meal/rest break for shifts exceeding 4 hours (min 30 min; 60 min standard for 8h Shop & Office, 45 min for 8h Factories Ordinance). |
| **SL-HC-06** | Minimum 11 hours (660 minutes) rest gap between the end of one shift and the start of the next shift. |
| **SL-HC-07 / SL-HC-08** | Night shifts (22:00–05:00) require explicit written consent and are strictly prohibited for minors (under 18). *(Enforced in shift validator & core solver group/consent model.)* |

### 4.7 Automated Roster Generation & Fairness Optimization (`FR-ROSTER`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-ROSTER-01** | The system shall generate schedules for any contiguous horizon of `1` to `31` days starting from `start_date` under the chosen statutory `regime` via `POST /api/rosters/generate`. | Must |
| **FR-ROSTER-02** | The solver shall accept optional `locked_assignments`, `preferences` (`preferred_shift_type_ids`, `avoid_dates`), `fairness_weights` (`night_balance_weight`, `weekend_balance_weight`, `overtime_balance_weight`, `preference_weight`, each `0–200`), and `time_limit_seconds` (`0.1–30.0s` for API requests; up to `120s` default in core standalone solver). | Must |
| **FR-ROSTER-03** | The objective function shall minimize weighted total shift load (with slight preference against unnecessary night shifts) plus night-shift spread (`max - min`), weekend-shift spread (`max - min`), overtime spread (in 30-minute units), and employee preference mismatches. | Must |
| **FR-ROSTER-04** | For `OPTIMAL` or `FEASIBLE` outcomes, the response shall include the complete list of assignments and computed `FairnessMetrics` (`overall_score` 0–100, night min/max, weekend min/max, overtime min/max minutes, and `preference_match_rate`). | Must |
| **FR-ROSTER-05** | The core solver module (`app.solver.roster_model`) shall accept `previous_assignments` from preceding published rosters so rolling rest windows, weekly/monthly overtime caps, and group shift limits remain accurate across roster boundaries, and shall preserve `UNKNOWN` status if the search terminates without proof of feasibility or infeasibility. | Must |
| **FR-ROSTER-06** | The system shall reject generation requests cleanly (HTTP `400` / `422`) if no active staff exist, no shift types exist, or locked assignments reference invalid IDs or out-of-window dates. | Must |

### 4.8 Asynchronous Background Solver Jobs (`FR-JOB`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-JOB-01** | The system shall allow enqueueing long-running roster generation requests asynchronously via `POST /api/rosters/jobs` (returning HTTP `202` with a unique `job_id` and status `PENDING`). | Should |
| **FR-JOB-02** | Clients shall be able to poll job status (`PENDING`, `RUNNING`, `COMPLETED`, `FAILED`), final `result`, or `error` via `GET /api/rosters/jobs/{job_id}`. | Should |

### 4.9 Manual Override & Shift Locking (`FR-OVR`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-OVR-01** | Supervisors shall be able to manually assign, reassign, clear (`new_shift_type_id = null`), or lock/unlock an employee's shift on a given date via `POST /api/rosters/assignments/override`. | Must |
| **FR-OVR-02** | Manual overrides shall be immediately validated against `HC-1`, `SL-HC-06` (11h rest), `SL-HC-02/03` (weekly cap), and `SL-HC-04` (1 rest day/week). Any hard-rule violation shall block the override with HTTP `422` and return detailed violation messages. | Must |
| **FR-OVR-03** | Compliant overrides that reduce a shift below its target headcount shall succeed while returning non-blocking coverage `warnings` identifying the affected shift/date shortfall. | Must |

### 4.10 Minimal-Disruption Roster Repair (`FR-REP`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-REP-01** | The system shall repair an existing roster via `POST /api/rosters/repair` given `existing_assignments`, newly reported `absences` (specific date or full roster window), and `locked_assignments` (merged with existing locked flags and approved leaves). | Must |
| **FR-REP-02** | The repair solver shall seed CP-SAT hints with prior assignments and minimize perturbation cost (heavily penalizing additions/removals relative to prior roster state) while enforcing all statutory hard constraints. | Must |
| **FR-REP-03** | The repair response shall report `unchanged_count`, `changed_count`, `removed_assignments`, and annotate every returned assignment with `diff_status` (`UNCHANGED`, `REASSIGNED`, or `ADDED`). | Must |

### 4.11 Infeasibility Diagnostics & Explainability (`FR-DIAG`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-DIAG-01** | When generation or repair yields `INFEASIBLE`, the system shall run root-cause diagnostics detecting: headcount shortages (`SL-COV-01`), skill shortages (`SL-SKILL-01`), weekly rest capacity shortfalls (`SL-HC-04`), weekly hours capacity deficits (`SL-HC-02`), 11h rest handover conflicts (`SL-HC-06`), lock-vs-leave conflicts (`SL-LOCK-01`), and general combined infeasibility (`SL-SOLVER-01`). | Must |
| **FR-DIAG-02** | Each finding shall be returned in both human-readable plain strings and structured `DiagnosticItem` objects (`rule_code`, `severity`, `affected_date`, `shift_name`, `deficit_count`, `summary`, `suggested_action`), capped at up to 8 deduplicated top-priority items. | Must |

### 4.12 Independent Compliance Auditor (`FR-AUDIT`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-AUDIT-01** | The system shall provide a standalone compliance validation endpoint (`POST /compliance/validate-roster`) implemented independently of Google OR-Tools CP-SAT. | Must |
| **FR-AUDIT-02** | The auditor shall check window boundaries (`WINDOW-01`), active staff existence (`STAFF-01`), shift validity (`SHIFT-01`), approved leave conflicts (`LEAVE-HC-01`), daily net limits (`SL-HC-01`), max 1 shift/day (`HC-1`), 11h rest gaps including overnight transitions (`SL-HC-06`), weekly hours caps (`SL-HC-02/03`), 1 rest day per 7 days (`SL-HC-04`), shift headcount (`HC-2`), and skill coverage (`HC-3`). | Must |
| **FR-AUDIT-03** | The auditor shall return `valid` (boolean), `rule_pack_version`, `regime`, `checked_assignments`, `violation_count`, and detailed `findings`. | Must |

### 4.13 Roster Versioning & Publish Workflow (`FR-VER`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-VER-01** | Users shall be able to persist generated or repaired rosters as immutable numbered versions (`v1`, `v2`, …) under a parent `Roster` record (`POST /api/rosters/versions`), storing `solver_status`, `fairness_score`, `notes`, and all assignment snapshots (`net_minutes`, `is_night`, `is_locked`, `diff_status`). | Must |
| **FR-VER-02** | Users shall be able to retrieve roster version history ordered newest first, optionally filtered by `roster_id`. | Must |
| **FR-VER-03** | Users shall be able to publish a specific version (`POST /api/rosters/versions/{id}/publish`), recording `published_by` and UTC `published_at`, setting the parent roster status to `published`, and automatically unpublishing any sibling versions of that roster. | Must |

### 4.14 Roster Export (`FR-EXP`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-EXP-01** | The system shall export any persisted roster version as a styled Excel workbook (`.xlsx`) via `GET /api/rosters/versions/{id}/export/xlsx` containing two worksheets: **Schedule Matrix** (employee rows × day columns with `OFF`/shift cells and total hours) and **Assignments Log** (tabular record of date, code, name, shift, net hours, night, locked, and diff status). | Must |
| **FR-EXP-02** | The system shall export any persisted roster version as a styled landscape A4 PDF report via `GET /api/rosters/versions/{id}/export/pdf` with header metadata (roster name, version, status, start date, horizon, regime, rule pack) and repeating table headers across pages. | Must |

### 4.15 Payroll Cost Estimation & Workforce Analytics (`FR-COST`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-COST-01** | The system shall estimate LKR payroll costs via `POST /compliance/cost-estimate`, separating regular hours, overtime hours (excess above weekly regular cap per ISO calendar week), weekly holiday (Sunday) hours, Poya/public holiday hours, and night-shift allowances (`LKR 350` flat per night shift in current engine). | Must |
| **FR-COST-02** | The system shall expose `GET /api/analytics/summary` (defaulting to the latest published version, or latest saved version) providing active staff count, version counts, fairness score, night/weekend shift spreads, hour/cost totals, compliance audit status, per-employee analytics breakdown, and independent audit results for up to the 10 most recent versions. | Should |

### 4.16 Frontend Experience & Navigation (`FR-UI`)

| ID | Requirement | Priority |
| --- | --- | :---: |
| **FR-UI-01** | The frontend shall provide a responsive app shell with grouped navigation (`Plan`, `Operate`, `Insights`), collapsible desktop sidebar (persisted in `localStorage`), and mobile drawer overlay for viewports `<= 900px`. | Should |
| **FR-UI-02** | The frontend shall support a keyboard-accessible command palette (`Ctrl+K` / `Cmd+K`, dismissed via `Escape`) for quick navigation between pages. | Could |
| **FR-UI-03** | The frontend shall support switching between Light and Dark themes and display a live backend health/latency indicator polling `/health` every 30 seconds along with the active rule pack badge (`SL-2026-v1`). | Could |

---

## 5. Non-Functional Requirements

### 5.1 Performance & Scalability

| ID | Requirement | Target Metric |
| --- | --- | --- |
| **NFR-PERF-01** | Standard CRUD API endpoints (staff, shifts, leaves, templates, versions) shall respond promptly under normal load. | p95 response time `< 500 ms` (excluding solver/export). |
| **NFR-PERF-02** | Synchronous CP-SAT roster generation/repair API calls shall honor a bounded search limit. | Configurable `0.1–30.0s` (default `5.0s` API; `120s` default core solver). |
| **NFR-PERF-03** | Long-running optimizations exceeding UI responsiveness thresholds shall be offloadable to background jobs (`/api/rosters/jobs`) returning HTTP `202` immediately. | Job enqueue `< 200 ms`. |
| **NFR-PERF-04** | Roster export generation (`.xlsx` and `.pdf`) for typical 7–31 day rosters (up to 100 employees) shall complete without browser timeout. | `< 5 seconds` per export. |
| **NFR-PERF-05** | Independent compliance audit of a saved roster version shall run fast enough for real-time analytics and pre-publish gating. | `< 1 second` per 31-day roster version. |

### 5.2 Reliability, Availability & Fault Tolerance

| ID | Requirement |
| --- | --- |
| **NFR-REL-01** | Database writes across multi-entity operations (e.g., template seeding, roster version saving, publishing, staff + contract creation) shall execute inside atomic SQLAlchemy transactions and roll back cleanly on `IntegrityError` or unexpected failures. |
| **NFR-REL-02** | The solver shall never silently return a non-compliant schedule; if no solution is found within the limit or constraints conflict, it shall explicitly return `INFEASIBLE` (or `UNKNOWN` in the core solver) with diagnostics. |
| **NFR-REL-03** | The backend container stack shall define a PostgreSQL healthcheck (`pg_isready`) so the API service starts only after the database is ready. |
| **NFR-REL-04** | API `/health` endpoint shall provide lightweight liveness checks for monitoring and frontend connectivity indicators. |

### 5.3 Security & Privacy

| ID | Requirement |
| --- | --- |
| **NFR-SEC-01** | **Credential & Secret Management:** Production secrets (DB passwords, JWT signing keys) must be supplied via environment variables or a secrets manager—never hardcoded or committed to source control. |
| **NFR-SEC-02** | **Authentication & Password Storage:** *(Production baseline)* Passwords must be hashed with a salted slow hash (bcrypt/Argon2). Development placeholder hashing (`sha256`) and demo credentials must be replaced before production deployment. |
| **NFR-SEC-03** | **Server-Side Authorization:** RBAC checks (`admin`, `supervisor`, `staff`) must be enforced on backend API routes, not solely in the React UI. |
| **NFR-SEC-04** | **Input Validation & Injection Prevention:** All request payloads shall be validated with Pydantic v2 schemas (type, bounds, enum checks); all database queries shall use SQLAlchemy parameterized ORM statements to prevent SQL injection. |
| **NFR-SEC-05** | **Least-Privilege Data Exposure:** Hourly wage rates, cost breakdowns, and admin settings must not be exposed to `staff` accounts. API error responses must not leak stack traces, internal file paths, or secrets. |
| **NFR-SEC-06** | **Transport & CORS:** Production deployments shall enforce HTTPS/TLS and restrict CORS `allow_origins` to explicit trusted frontend domains (replacing the local `http://localhost:5173` dev origin). |

### 5.4 Compliance & Auditability

| ID | Requirement |
| --- | --- |
| **NFR-AUD-01** | Roster versions are immutable snapshots once saved, retaining exact assignment details, fairness score, solver status, regime, and `rule_pack_version`. |
| **NFR-AUD-02** | Publish actions shall record `published_by` and UTC `published_at` timestamps for traceability. |
| **NFR-AUD-03** | Compliance verification shall follow a dual-layer defense: CP-SAT hard constraints during optimization plus an independent non-solver validator (`/compliance/validate-roster`). |

### 5.5 Usability & Accessibility

| ID | Requirement |
| --- | --- |
| **NFR-USA-01** | Interactive controls and SVG score gauges shall provide semantic ARIA labels (`aria-label`, `role="img"`) and keyboard support (e.g., `Ctrl+K`, `Escape`). |
| **NFR-USA-02** | Numeric metrics (hours, LKR currency, scores) shall use tabular numeral styling (`tabular-nums`) for clean vertical scanning. |
| **NFR-USA-03** | Diagnostic errors and statutory override rejections shall explain *what* rule failed, *where* (date/shift/employee), and *how* to fix it in plain English. |
| **NFR-USA-04** | The interface shall adapt cleanly across desktop and narrow/mobile screens (`<= 900px` breakpoint) and offer light/dark themes. |

### 5.6 Maintainability, Portability & Data Integrity

| ID | Requirement |
| --- | --- |
| **NFR-MNT-01** | **Versioned Rule Configuration:** Statutory limits must reside in external versioned JSON rule packs (`app/rules/*.json`), enabling future legal updates (e.g., `SL-2027-v1`) without rewriting solver logic. |
| **NFR-MNT-02** | **Schema Migrations:** All database schema changes shall be managed via Alembic migrations inheriting from `app.core.database.Base`. |
| **NFR-MNT-03** | **Database Portability:** The ORM layer shall run against PostgreSQL 16 in containerized/production environments and SQLite for rapid local development and automated unit testing. |
| **NFR-MNT-04** | **Referential & Domain Integrity:** The database shall enforce `UniqueConstraint` (e.g., unique employee code, email, skill name, staff-skill pair, roster version number, assignment tuple) and `CheckConstraint` rules (`end_date >= start_date`, `start_time <> end_time`, `break_minutes >= 0`, `required_staff >= 0`, `required_count > 0`). |
| **NFR-MNT-05** | **Code Quality & CI Governance:** Automated checks shall cover Python linting (`ruff`), backend tests (`pytest` / `unittest`), TypeScript compilation (`tsc -b`), and frontend linting (`oxlint`), following branch/PR conventions documented in `CONTRIBUTING.md`. |
| **NFR-MNT-06** | **Containerized Deployment:** Backend API and PostgreSQL 16 shall be runnable via Docker Compose for reproducible local, staging, and evaluation environments. |

### 5.7 Interoperability

| ID | Requirement |
| --- | --- |
| **NFR-INT-01** | All backend endpoints shall communicate via JSON over HTTP/REST with auto-generated OpenAPI/Swagger documentation exposed at `/docs`. |
| **NFR-INT-02** | Exported `.xlsx` files shall conform to OOXML (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`) compatible with Microsoft Excel, LibreOffice Calc, and Google Sheets. |
| **NFR-INT-03** | Exported `.pdf` files shall conform to standard PDF (A4 Landscape) readable across desktop/mobile PDF viewers and print workflows. |

---

## 6. System Constraints and Assumptions

### 6.1 Technical & Architectural Constraints
1. **Technology Stack:** Backend is standardized on Python 3, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2, Google OR-Tools CP-SAT, OpenPyXL, and ReportLab. Frontend is standardized on React 19, TypeScript, Vite, React Router 7, and Axios.
2. **Database Engine:** PostgreSQL 16 is the target production database; SQLite is supported only for local single-process development and tests.
3. **In-Memory Background Job Store:** In the current architecture, asynchronous solver jobs (`_SOLVER_JOBS`) are stored in-process in memory. A single worker process retains job state; multi-worker or production deployments require replacing this store with a persistent queue/broker (e.g., Redis + Celery/RQ or DB-backed job table) so job state survives restarts and scales horizontally.
4. **Browser Compatibility:** The frontend targets modern evergreen browsers (Chrome, Edge, Firefox, Safari) with JavaScript and `localStorage` enabled.

### 6.2 Algorithmic & Solver Constraints
1. **NP-Hard Complexity:** Shift rostering with multi-period legal constraints is NP-hard. Large employee pools, long horizons (`> 31` days), or tight competing rules may reach the solver time limit before proving optimality (`FEASIBLE` or `UNKNOWN` status).
2. **Integer Arithmetic:** CP-SAT requires integer variables and coefficients. All shift times, break offsets, and working durations are represented as integer minutes (no fractional/floating-point arithmetic inside constraints).
3. **Shift Definition Rules:** Shift start and end times cannot be identical; an end time earlier than the start time denotes an overnight shift crossing midnight. Unpaid breaks must be ordered, positive, and non-overlapping, and `work_minutes` must equal elapsed shift time minus total unpaid break minutes.
4. **Bounded Horizon per API Call:** REST generation and repair endpoints enforce a scheduling horizon of `1` to `31` days per request.

### 6.3 Regulatory & Policy Constraints
1. **Jurisdiction Scope:** Statutory rule packs are tailored specifically to Sri Lankan labour legislation (`shop_and_office` and `factories_ordinance`). Non-Sri Lankan jurisdictions require authoring additional versioned rule packs.
2. **Statutory Multiplier Configuration Notice:** `sri_lanka_2026_v1.json` currently declares `weekly_holiday_multiplier: 2.0` and `poya_holiday_multiplier: 2.0`, whereas the current `cost_estimator.py` applies an extra `+0.5x` premium (total `1.5x`) for Sunday and Poya/public holiday hours alongside `1.5x` overtime and a flat `LKR 350` night allowance. Rule-pack owners/HR must formally confirm and align the applicable statutory multiplier convention per regime before using cost estimates for payroll reconciliation.
3. **Holiday Entitlement Granularity:** Half-day holidays, conditional statutory holidays, and compensatory day-off-in-lieu rules require policy-specific modeling beyond the baseline full midnight-to-midnight weekly rest day rule.

### 6.4 Security / Current-State Constraints
1. **Auth Transition:** The current repository ships with a demo login endpoint (`admin@shiftcore.lk`) and placeholder SHA-256 password hashing pending integration of the production bcrypt + JWT RBAC module. ShiftCore must **not** be exposed to the public internet or real personal data until production authentication, authorization middleware, TLS, secret rotation, and restricted CORS are enabled.

### 6.5 Assumptions
1. **Complete Historical Assignments:** For rolling rest windows, weekly/monthly overtime caps, and group shift limits across roster periods, callers are assumed to supply complete `previous_assignments` from preceding published rosters. Empty history is interpreted strictly as no prior work.
2. **Consistency of Historical Shift Definitions:** Historical assignments are evaluated against the currently supplied shift definitions; historical shift start/end times and breaks are assumed to match.
3. **Single Primary Timezone:** Operational timestamps and shift wall-clock calculations assume a consistent site timezone (default `Asia/Colombo`, UTC+05:30).
4. **Default Workweek:** Weeks begin on Monday unless explicitly configured otherwise via `week_start_weekday` in the core solver model.
5. **Skill Overlap Credit:** An employee certified in multiple required skills may simultaneously count toward multiple skill minima on the same shift.
6. **Accurate Master Data:** Supervisors/Admins are assumed to maintain accurate active/inactive employee statuses, hourly wage rates, certifications, written night-work consents, and approved leave records before generating rosters.
7. **Illustrative Thresholds in Demos:** Seeded template staff counts, hourly rates, and demo solver thresholds are illustrative defaults and must be verified by the deploying organization's HR/legal owner.

---

## Appendix A: Statutory Rule Pack Summary (`SL-2026-v1`)

| Parameter | Shop & Office (`shop_and_office`) | Factories Ordinance (`factories_ordinance`) |
| --- | :---: | :---: |
| **Governing Statute** | Shop and Office Employees Act, No. 19 of 1954 | Factories Ordinance, No. 45 of 1942 |
| **Max Daily Regular Work** | 480 min (8 hrs) | 480 min (8 hrs) |
| **Max Daily Spread-Over** | 720 min (12 hrs) | 720 min (12 hrs) |
| **Max Weekly Regular Work** | 2,700 min (45 hrs) | 2,880 min (48 hrs) |
| **Max Weekly Overtime** | 720 min (12 hrs) | 720 min (12 hrs) |
| **Max Monthly Overtime** | 2,880 min (48 hrs) | 2,880 min (48 hrs) |
| **Min Rest Between Shifts** | 660 min (11 hrs) | 660 min (11 hrs) |
| **Min Full Rest Days / Week** | 1 day | 1 day |
| **Min Break (Shift > 4h)** | 30 min | 30 min |
| **Standard Break (8h Shift)** | 60 min | 45 min |
| **Night Window** | `22:00 – 05:00` | `22:00 – 05:00` |
| **Written Night Consent Required** | Yes | Yes |
| **Default Max Monthly Night Shifts** | 10 | 10 |
| **Overtime Multiplier (Rule Pack)** | `1.5x` | `1.5x` |
| **Weekly / Poya Holiday Multiplier (Rule Pack)** | `2.0x` *(see Section 6.3)* | `2.0x` *(see Section 6.3)* |

---

## Appendix B: Key API Module Overview

| Base Prefix | Router Module | Responsibility |
| --- | --- | --- |
| `/health` | `app.main` | Service liveness check. |
| `/auth/login`, `/api/auth/login` | `app.api.auth` | User sign-in and bearer token issuance. |
| `/api/templates` | `app.api.templates` | Site configuration and industry starter templates. |
| `/api/staff`, `/api/skills` | `app.api.staff` | Staff CRUD, skills, staff-skill assignment, and contracts. |
| `/api/shift-types`, `/api/coverage-requirements` | `app.api.shift_types` | Compliant shift types, headcount coverage, and skill requirements. |
| `/api/leaves` | `app.api.leaves` | Leave, medical, and unavailability requests and approvals. |
| `/compliance` | `app.api.compliance` | Rule pack inspection, shift compliance check, cost estimation, and independent roster audit. |
| `/api/rosters` | `app.api.roster` | CP-SAT generation, background jobs, manual override/locking, repair, and diagnostics. |
| `/api/rosters/versions` | `app.api.roster_versions` | Version persistence, history, publish workflow, `.xlsx` and `.pdf` exports. |
| `/api/analytics` | `app.api.analytics` | Fairness, LKR payroll cost, and recent-version compliance summary. |
