# ShiftCore Contribution & Git Governance Guide

## 1. Branching Strategy
- **`main`**: Production-ready, protected release branch. Direct commits are prohibited.
- **`develop`**: Active integration branch for sprint deliverables. All feature branches merge here first via Pull Request.
- **`feature/SC-<ticket>-<short-slug>`**: Single-owner feature branches created off `develop` (e.g., `feature/SC-111-auth-rbac`).
- **`fix/SC-<ticket>-<short-slug>`**: Bugfix branches created off `develop`.

## 2. Conventional Commit Format
All commits must follow:
`<type>(SC-<ticket>): <imperative summary>`

Allowed types: `feat`, `fix`, `docs`, `test`, `ci`, `refactor`, `chore`.

Examples:
- `feat(SC-111): implement JWT authentication and RBAC middleware`
- `test(SC-119): add PyTest suite for auth and CRUD endpoints`
- `docs(SC-103): add branching workflow and commit conventions`

## 3. Pull Request Checklist
1. Branch is updated with the latest `develop`.
2. All automated GitHub Actions CI checks (lint, typecheck, unit tests) pass.
3. PR description links the corresponding Jira ticket (`SC-XXX`) and summarizes tested endpoints/screens.
4. Peer or Scrum Master review is completed before merging into `develop`.