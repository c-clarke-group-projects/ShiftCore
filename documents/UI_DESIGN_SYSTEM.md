# ShiftCore UI Design System & Layout Specification (`SC-104`)

## 1. Visual Identity & Colour Palette
ShiftCore uses a high-clarity operational dashboard palette optimized for shift supervisors and administrators managing dense weekly rosters:

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--color-primary` | `#0F766E` (Deep Teal) | Primary actions, active sidebar indicators, solver trigger buttons |
| `--color-primary-hover` | `#115E59` | Hover state for primary buttons |
| `--color-secondary` | `#4F46E5` (Indigo) | Secondary actions, role badges, template highlights |
| `--color-bg-app` | `#F8FAFC` (Slate 50) | Main application canvas background |
| `--color-bg-surface` | `#FFFFFF` | Cards, data tables, modal dialogs, form containers |
| `--color-text-primary` | `#0F172A` (Slate 900) | Headings, primary table data |
| `--color-text-muted` | `#64748B` (Slate 500) | Labels, helper text, timestamps |
| `--color-success` | `#15803D` / `#DCFCE7` | Compliant shift badges, active staff status |
| `--color-warning` | `#B45309` / `#FEF3C7` | Soft-rule warnings, expiring skill certifications |
| `--color-danger` | `#B91C1C` / `#FEE2E2` | Hard-constraint violations, coverage gaps, errors |

## 2. Typography
- **Primary UI Font:** `Inter`, system-ui, `-apple-system`, sans-serif.
- **Monospace Font:** `JetBrains Mono`, monospace (for shift time ranges `08:00–17:00`, rule codes, and solver job IDs).
- **Scale:**
  - Page Title (`H1`): `24px` (`1.5rem`), Semi-Bold (`600`)
  - Section Header (`H2`): `18px` (`1.125rem`), Semi-Bold (`600`)
  - Body / Table Cell: `14px` (`0.875rem`), Regular (`400`)
  - Badge / Table Header: `12px` (`0.75rem`), Medium (`500`), Uppercase tracking

## 3. Application Shell & Navigation Architecture
- **Fixed Left Sidebar (`240px` desktop, collapsible drawer on mobile):**
  - Brand header (`ShiftCore` logo + active `Site` selector)
  - Primary navigation links:
    1. **Dashboard** (`/`)
    2. **Workplace Setup** (`/workplace` — `SC-118`)
    3. **Staff Management** (`/staff` — `SC-115`)
    4. **Shifts & Coverage** (`/shifts` — `SC-116`)
    5. **Roster Generator** (`/roster` — Sprint 2)
    6. **Compliance & Rules** (`/rules` — Sprint 2)
- **Top Utility Bar (`64px` height):**
  - Breadcrumb / current page title
  - Active Sri Lankan Labour Rule Pack badge (e.g., `Shop & Office Act`)
  - Logged-in user profile pill (`Name`, `Role: Admin / Supervisor / Staff`, `Logout`)
- **Main Content Area:** Max width `1440px`, `24px` outer padding, responsive 12-column CSS Grid.

## 4. Core Component Standards
- **Data Tables:** Sticky header (`#F1F5F9`), `48px` row height, hover highlight (`#F8FAFC`), right-aligned action buttons (`Edit`, `Skills`, `Contract`, `Delete`).
- **Forms & Modals:** Stacked labels above inputs (`14px`), inline validation messages in `--color-danger`, primary submit button pinned bottom-right.
- **Shift Pills:** Colour-coded by shift type (`Day` = Teal `#CCFBF1`, `Evening` = Indigo `#E0E7FF`, `Night` = Slate `#E2E8F0` with moon icon).