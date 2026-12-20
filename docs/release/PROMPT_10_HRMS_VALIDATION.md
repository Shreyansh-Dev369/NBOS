# NBOS V2 — HRMS Validation Report

**Module Code:** `hrms`  
**Dependency:** `erp_core` (reuses `ERPDepartment` as the canonical department entity)  
**Migration:** `0014_v2_hrms`  
**Status:** Implemented & verified on PostgreSQL 16 + `pgvector`

## 1. Capabilities Implemented
- **Organization Structure:** Extends `erp_departments` (`parent_department_id`, `description`, `cost_center`); adds `hr_teams`, `hr_designations`, and `/org-chart` reporting hierarchy endpoint.
- **Employee Management:** Full profiles (`hr_employees`), lifecycle status (`active`, `probation`, `on_leave`, `notice_period`, `resigned`, `terminated`), immutable `hr_employment_history`, manager cycle detection, PII redaction (`personal_email`, `personal_phone`, `date_of_birth`, `home_address`, `national_id_masked`, `emergency_contact_*`, `notes` omitted without `hr.employees.sensitive.read` or self-ownership).
- **Employee Documents:** Real secure local disk upload/download (`services/file_storage.py`) with extension/MIME allowlist, 5 MB limit, SHA-256 digest, path-traversal guard, confidential gating, and `Content-Disposition: attachment` + `X-Content-Type-Options: nosniff`.
- **Attendance Management:** Explicit timezone check-in/out (`manual_web`), duplicate date guard (`uq_hr_att_org_emp_date`), checkout >= check-in validation, break minutes, working hours (`Decimal` `0.01`), late/early flags, correction requests (`hr_attendance_corrections`) with manager approval workflow.
- **Leave Management:** Leave types, policies, balances (`allocated + carried_forward - used - pending`), leave request submission with date overlap rejection (`409`) and insufficient balance rejection (`422`), manager approve/reject with required rejection reason, automatic `on_leave` attendance day creation.
- **Recruitment & ATS:** Strictly separated `hr_candidates`, `hr_job_openings`, `hr_job_applications`, `hr_interviews` (scheduling, rating, feedback, recommendation), and atomic **Hire & Convert to Employee** (`POST /recruitment/applications/{id}/hire`, gated by `hr.recruitment.decide`).

## 2. Explicit Scope Boundaries / Honest Disclosures
- Attendance is strictly manual web check-in/out and manager-approved corrections (no GPS or biometric hardware integration claimed).
- Recruitment is strictly internal applicant tracking (no external job-board syndication claimed).

## 3. Verified Test Evidence
- `test_v2_end_to_end_workflows_rbac_and_tenant_isolation` (PG16): verified Workflow E (job -> candidate -> application -> interview -> hire -> employee), PII redaction for non-sensitive caller, confidential document `403` denial, duplicate attendance `409`, exact `7.50h` working-hours calculation, leave overlap `409`, approval lifecycle, and cross-tenant IDOR `403`.
- Frontend UI (`/app/hrms`): Vitest test asserts employee row and `Redacted` PII indicator.
