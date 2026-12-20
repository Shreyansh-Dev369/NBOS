"use client";

import { useState, type FormEvent } from "react";
import { Plus, RefreshCw, ShieldAlert, UserPlus } from "lucide-react";
import {
  ModuleAccessGuard,
  formatDisplayDate,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select, Textarea } from "@/components/ui/form-field";
import { MetricStrip } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { SectionTabs } from "@/components/ui/section-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";

type HRTab = "employees" | "org" | "attendance" | "leave" | "recruitment";

interface HRMSSummary {
  total_employees: number;
  active_employees: number;
  probation_employees: number;
  on_leave_employees: number;
  departments_count: number;
  teams_count: number;
  pending_attendance_corrections: number;
  pending_leave_requests: number;
  open_job_openings: number;
  total_candidates: number;
  active_applications: number;
  attendance_today_present: number;
  attendance_note: string;
  recruitment_note: string;
}

interface HREmployee {
  id: string;
  employee_code: string;
  full_name: string;
  work_email: string;
  job_title: string;
  department_name: string | null;
  team_name: string | null;
  manager_name: string | null;
  employment_type: string;
  employment_status: string;
  joining_date: string;
  timezone: string;
  sensitive_fields_visible: boolean;
  personal_email: string | null;
  national_id_masked: string | null;
}

interface OrgChartData {
  departments: { id: string; code: string; name: string; cost_center: string; employee_count: number; parent_department_id: string | null }[];
  employees: { employee_id: string; employee_code: string; full_name: string; job_title: string; department_name: string | null; manager_employee_id: string | null; employment_status: string }[];
}

interface AttendanceRow {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  attendance_date: string;
  timezone: string;
  working_hours: string;
  status: string;
  is_late: boolean;
  source: string;
}

interface LeaveType {
  id: string;
  code: string;
  name: string;
  default_annual_days: string;
}

interface LeaveBalance {
  id: string;
  employee_name: string;
  leave_type_name: string;
  year: number;
  allocated_days: string;
  used_days: string;
  pending_days: string;
  available_days: string;
}

interface LeaveReq {
  id: string;
  employee_name: string;
  leave_type_name: string;
  start_date: string;
  end_date: string;
  days_count: string;
  reason: string;
  status: string;
  rejection_reason: string;
}

interface JobOpening {
  id: string;
  code: string;
  title: string;
  department_name: string | null;
  employment_type: string;
  status: string;
  headcount: number;
  application_count: number;
}

interface ApplicationRow {
  id: string;
  job_title: string;
  candidate_name: string;
  candidate_email: string;
  stage: string;
  offer_status: string;
  hiring_decision: string;
  converted_employee_id: string | null;
}

interface HRBundle {
  summary: HRMSSummary | null;
  employees: HREmployee[];
  orgChart: OrgChartData;
  attendance: AttendanceRow[];
  leaveTypes: LeaveType[];
  leaveBalances: LeaveBalance[];
  leaveRequests: LeaveReq[];
  jobs: JobOpening[];
  applications: ApplicationRow[];
}

export default function HRMSPage() {
  return (
    <ModuleAccessGuard
      moduleCode="hrms"
      moduleName="HRMS"
      permission="hr.employees.read"
      loadingLabel="Loading HRMS workspace..."
    >
      <HRMSPageInner />
    </ModuleAccessGuard>
  );
}

function HRMSPageInner() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;
  const [tab, setTab] = useState<HRTab>("employees");
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const [empForm, setEmpForm] = useState({
    first_name: "",
    last_name: "",
    work_email: "",
    job_title: "",
    joining_date: new Date().toISOString().slice(0, 10),
    department_id: "",
    employment_type: "full_time",
  });
  const [leaveForm, setLeaveForm] = useState({
    employee_id: "",
    leave_type_id: "",
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    reason: "",
  });
  const [jobForm, setJobForm] = useState({
    title: "",
    location: "Remote",
    headcount: "1",
    description: "",
  });

  const canRecruit = hasPermission("hr.recruitment.read");

  const { data, loading, error, reload } = useAsyncResource<HRBundle>(
    async () => {
      const [summary, empRes, orgChart, attendance, leaveTypes, leaveBalances, leaveRequests] =
        await Promise.all([
          apiFetch<HRMSSummary>(`/api/v1/organizations/${orgId}/hrms/summary`),
          apiFetch<{ items: HREmployee[] }>(`/api/v1/organizations/${orgId}/hrms/employees`),
          apiFetch<OrgChartData>(`/api/v1/organizations/${orgId}/hrms/org-chart`),
          apiFetch<AttendanceRow[]>(`/api/v1/organizations/${orgId}/hrms/attendance`),
          apiFetch<LeaveType[]>(`/api/v1/organizations/${orgId}/hrms/leave/types`),
          apiFetch<LeaveBalance[]>(`/api/v1/organizations/${orgId}/hrms/leave/balances`),
          apiFetch<LeaveReq[]>(`/api/v1/organizations/${orgId}/hrms/leave/requests`),
        ]);
      let jobs: JobOpening[] = [];
      let applications: ApplicationRow[] = [];
      if (canRecruit) {
        [jobs, applications] = await Promise.all([
          apiFetch<JobOpening[]>(`/api/v1/organizations/${orgId}/hrms/recruitment/jobs`),
          apiFetch<ApplicationRow[]>(`/api/v1/organizations/${orgId}/hrms/recruitment/applications`),
        ]);
      }
      return {
        summary,
        employees: empRes.items,
        orgChart,
        attendance,
        leaveTypes,
        leaveBalances,
        leaveRequests,
        jobs,
        applications,
      };
    },
    {
      summary: null,
      employees: [],
      orgChart: { departments: [], employees: [] },
      attendance: [],
      leaveTypes: [],
      leaveBalances: [],
      leaveRequests: [],
      jobs: [],
      applications: [],
    },
    Boolean(orgId),
    [orgId, canRecruit]
  );

  const handleCreateEmployee = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setActionError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/hrms/employees`, {
        method: "POST",
        body: JSON.stringify({
          ...empForm,
          department_id: empForm.department_id || null,
        }),
      });
      setEmpModalOpen(false);
      setActionMsg("Employee profile created.");
      reload();
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : "Failed to create employee.");
    }
  };

  const handleCheckIn = async (employeeId: string) => {
    if (!orgId) return;
    setActionError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/hrms/attendance/check-in`, {
        method: "POST",
        body: JSON.stringify({ employee_id: employeeId }),
      });
      setActionMsg("Attendance check-in recorded (manual web).");
      reload();
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : "Check-in failed.");
    }
  };

  const handleCreateLeave = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setActionError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/hrms/leave/requests`, {
        method: "POST",
        body: JSON.stringify({
          employee_id: leaveForm.employee_id || null,
          leave_type_id: leaveForm.leave_type_id,
          start_date: leaveForm.start_date,
          end_date: leaveForm.end_date,
          reason: leaveForm.reason,
        }),
      });
      setLeaveModalOpen(false);
      setActionMsg("Leave request submitted.");
      reload();
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : "Failed to submit leave.");
    }
  };

  const handleDecideLeave = async (reqId: string, decision: "approve" | "reject") => {
    if (!orgId) return;
    setActionError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/hrms/leave/requests/${reqId}/decide`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          rejection_reason: decision === "reject" ? "Team coverage conflict" : "",
        }),
      });
      setActionMsg(`Leave request ${decision}d.`);
      reload();
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : "Decision failed.");
    }
  };

  const handleCreateJob = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setActionError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/hrms/recruitment/jobs`, {
        method: "POST",
        body: JSON.stringify({
          title: jobForm.title,
          location: jobForm.location,
          headcount: Number(jobForm.headcount) || 1,
          description: jobForm.description,
        }),
      });
      setJobModalOpen(false);
      setActionMsg("Job opening created.");
      reload();
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : "Failed to create job.");
    }
  };

  const handleHireConvert = async (applicationId: string) => {
    if (!orgId) return;
    setActionError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/hrms/recruitment/applications/${applicationId}/hire`,
        {
          method: "POST",
          body: JSON.stringify({ joining_date: new Date().toISOString().slice(0, 10) }),
        }
      );
      setActionMsg("Candidate converted to employee onboarding profile.");
      reload();
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : "Hire conversion failed.");
    }
  };

  return (
    <AppShell
      title="Human Resource Management"
      subtitle="Employees, org hierarchy, attendance, leave workflows, and internal applicant tracking."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          {hasPermission("hr.employees.write") && (
            <Button size="sm" onClick={() => setEmpModalOpen(true)}>
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Employee
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {data.summary && (
          <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-tint-slate)] px-4 py-2.5 text-xs text-[var(--nbos-ink-secondary)]">
            <strong className="font-semibold text-[var(--nbos-ink-primary)]">Scope:</strong>{" "}
            {data.summary.attendance_note} {data.summary.recruitment_note}
          </div>
        )}

        {(actionError || error) && (
          <ErrorState message={actionError ?? error ?? ""} onRetry={reload} />
        )}
        {actionMsg && (
          <div
            role="status"
            className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-success-border)] bg-[var(--nbos-success-tint)] px-4 py-2 text-xs font-medium text-[var(--nbos-success)]"
          >
            {actionMsg}
          </div>
        )}

        {loading ? (
          <LoadingState label="Loading HRMS records..." />
        ) : (
          <>
            {data.summary && (
              <MetricStrip
                items={[
                  { label: "Total Employees", value: data.summary.total_employees, tone: "default" },
                  { label: "Active", value: data.summary.active_employees, tone: "success" },
                  { label: "Pending Leave", value: data.summary.pending_leave_requests, tone: "warning" },
                  { label: "Open Roles", value: data.summary.open_job_openings, tone: "accent" },
                ]}
              />
            )}

            <SectionTabs<HRTab>
              value={tab}
              onChange={setTab}
              tabs={[
                { code: "employees", label: "Employees", count: data.employees.length },
                { code: "org", label: "Org Structure", count: data.orgChart.departments.length },
                { code: "attendance", label: "Attendance", count: data.attendance.length },
                { code: "leave", label: "Leave", count: data.leaveRequests.length },
                ...(canRecruit
                  ? [{ code: "recruitment" as HRTab, label: "Recruitment", count: data.jobs.length }]
                  : []),
              ]}
            />

            {tab === "employees" && (
              <PagePanel title="Employee Directory" padded={false}>
                {data.employees.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      title="No employees yet"
                      description="Create an employee profile or convert a hired candidate from Recruitment."
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3">Code</th>
                          <th className="px-4 py-3">Name</th>
                          <th className="px-4 py-3">Title & Dept</th>
                          <th className="px-4 py-3">Manager</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">Joined</th>
                          <th className="px-4 py-3">PII Access</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                        {data.employees.map((e) => (
                          <tr key={e.id} className="hover:bg-[var(--nbos-hover-bg)]">
                            <td className="nbos-mono px-4 py-3 font-medium">{e.employee_code}</td>
                            <td className="px-4 py-3">
                              <p className="font-semibold">{e.full_name}</p>
                              <p className="text-[11px] text-[var(--nbos-ink-muted)]">{e.work_email}</p>
                            </td>
                            <td className="px-4 py-3">
                              <p>{e.job_title || "—"}</p>
                              <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                                {e.department_name || "Unassigned"}
                              </p>
                            </td>
                            <td className="px-4 py-3">{e.manager_name || "—"}</td>
                            <td className="px-4 py-3">
                              <Badge tone={getStatusBadgeTone(e.employment_status)}>
                                {e.employment_status.replace("_", " ")}
                              </Badge>
                            </td>
                            <td className="nbos-mono px-4 py-3">{formatDisplayDate(e.joining_date)}</td>
                            <td className="px-4 py-3">
                              {e.sensitive_fields_visible ? (
                                <Badge tone="warning">Authorized</Badge>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--nbos-ink-muted)]">
                                  <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                                  Redacted
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </PagePanel>
            )}

            {tab === "org" && (
              <div className="grid gap-4 lg:grid-cols-2">
                <PagePanel title="Departments (Shared ERP Core)">
                  {data.orgChart.departments.length === 0 ? (
                    <EmptyState title="No departments" description="Create departments in ERP Core to organize teams." />
                  ) : (
                    <div className="space-y-2">
                      {data.orgChart.departments.map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-3 text-xs"
                        >
                          <div>
                            <p className="font-semibold">{d.name}</p>
                            <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                              {d.code} {d.cost_center ? `· CC ${d.cost_center}` : ""}
                            </p>
                          </div>
                          <Badge tone="neutral">{d.employee_count} staff</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </PagePanel>
                <PagePanel title="Reporting Hierarchy">
                  <div className="space-y-2">
                    {data.orgChart.employees.map((n) => (
                      <div
                        key={n.employee_id}
                        className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-3 text-xs"
                      >
                        <div>
                          <p className="font-semibold">{n.full_name}</p>
                          <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                            {n.job_title || n.employee_code} · {n.department_name || "No Dept"}
                          </p>
                        </div>
                        <Badge tone={n.manager_employee_id ? "info" : "accent"}>
                          {n.manager_employee_id ? "Reports in hierarchy" : "Top level"}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </PagePanel>
              </div>
            )}

            {tab === "attendance" && (
              <PagePanel
                title="Attendance Logs"
                subtitle="Timezone-explicit manual web attendance tracking."
                action={
                  (() => {
                    const firstEmp = data.employees[0];
                    if (!hasPermission("hr.attendance.approve") || !firstEmp) {
                      return undefined;
                    }
                    return (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleCheckIn(firstEmp.id)}
                      >
                        Quick Check-In ({firstEmp.employee_code})
                      </Button>
                    );
                  })()
                }
                padded={false}
              >
                {data.attendance.length === 0 ? (
                  <div className="p-6">
                    <EmptyState title="No attendance records" description="Daily check-ins and approved leave days appear here." />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3">Employee</th>
                          <th className="px-4 py-3">Date</th>
                          <th className="px-4 py-3">Timezone</th>
                          <th className="px-4 py-3">Hours</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                        {data.attendance.map((a) => (
                          <tr key={a.id}>
                            <td className="px-4 py-3 font-medium">{a.employee_name}</td>
                            <td className="nbos-mono px-4 py-3">{a.attendance_date}</td>
                            <td className="nbos-mono px-4 py-3">{a.timezone}</td>
                            <td className="nbos-num px-4 py-3">{a.working_hours}h</td>
                            <td className="px-4 py-3">
                              <Badge tone={getStatusBadgeTone(a.status)}>{a.status}</Badge>
                            </td>
                            <td className="nbos-mono px-4 py-3 text-[var(--nbos-ink-muted)]">{a.source}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </PagePanel>
            )}

            {tab === "leave" && (
              <div className="space-y-4">
                <PagePanel
                  title="Leave Requests"
                  action={
                    hasPermission("hr.leave.write") && data.leaveTypes.length > 0 ? (
                      <Button size="sm" onClick={() => setLeaveModalOpen(true)}>
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Request Leave
                      </Button>
                    ) : undefined
                  }
                  padded={false}
                >
                  {data.leaveRequests.length === 0 ? (
                    <div className="p-6">
                      <EmptyState title="No leave requests" description="Submitted leave applications appear here for approval." />
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                          <tr>
                            <th className="px-4 py-3">Employee</th>
                            <th className="px-4 py-3">Type</th>
                            <th className="px-4 py-3">Dates</th>
                            <th className="px-4 py-3">Days</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                          {data.leaveRequests.map((r) => (
                            <tr key={r.id}>
                              <td className="px-4 py-3 font-medium">{r.employee_name}</td>
                              <td className="px-4 py-3">{r.leave_type_name}</td>
                              <td className="nbos-mono px-4 py-3">
                                {r.start_date} → {r.end_date}
                              </td>
                              <td className="nbos-num px-4 py-3">{r.days_count}</td>
                              <td className="px-4 py-3">
                                <Badge tone={getStatusBadgeTone(r.status)}>{r.status}</Badge>
                              </td>
                              <td className="px-4 py-3">
                                {r.status === "pending" && hasPermission("hr.leave.approve") ? (
                                  <div className="flex gap-1.5">
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      onClick={() => void handleDecideLeave(r.id, "approve")}
                                    >
                                      Approve
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => void handleDecideLeave(r.id, "reject")}
                                    >
                                      Reject
                                    </Button>
                                  </div>
                                ) : (
                                  <span className="text-[var(--nbos-ink-muted)]">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </PagePanel>

                {data.leaveBalances.length > 0 && (
                  <PagePanel title="Leave Balances" padded={false}>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                          <tr>
                            <th className="px-4 py-3">Employee</th>
                            <th className="px-4 py-3">Type</th>
                            <th className="px-4 py-3">Year</th>
                            <th className="px-4 py-3">Allocated</th>
                            <th className="px-4 py-3">Used</th>
                            <th className="px-4 py-3">Pending</th>
                            <th className="px-4 py-3">Available</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                          {data.leaveBalances.map((b) => (
                            <tr key={b.id}>
                              <td className="px-4 py-3 font-medium">{b.employee_name}</td>
                              <td className="px-4 py-3">{b.leave_type_name}</td>
                              <td className="nbos-mono px-4 py-3">{b.year}</td>
                              <td className="nbos-num px-4 py-3">{b.allocated_days}</td>
                              <td className="nbos-num px-4 py-3">{b.used_days}</td>
                              <td className="nbos-num px-4 py-3">{b.pending_days}</td>
                              <td className="nbos-num px-4 py-3 font-semibold text-[var(--nbos-success)]">
                                {b.available_days}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </PagePanel>
                )}
              </div>
            )}

            {tab === "recruitment" && canRecruit && (
              <div className="space-y-4">
                <PagePanel
                  title="Job Openings"
                  action={
                    hasPermission("hr.recruitment.write") ? (
                      <Button size="sm" onClick={() => setJobModalOpen(true)}>
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        New Opening
                      </Button>
                    ) : undefined
                  }
                  padded={false}
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3">Code</th>
                          <th className="px-4 py-3">Title</th>
                          <th className="px-4 py-3">Department</th>
                          <th className="px-4 py-3">Headcount</th>
                          <th className="px-4 py-3">Applications</th>
                          <th className="px-4 py-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                        {data.jobs.map((j) => (
                          <tr key={j.id}>
                            <td className="nbos-mono px-4 py-3">{j.code}</td>
                            <td className="px-4 py-3 font-semibold">{j.title}</td>
                            <td className="px-4 py-3">{j.department_name || "—"}</td>
                            <td className="nbos-num px-4 py-3">{j.headcount}</td>
                            <td className="nbos-num px-4 py-3">{j.application_count}</td>
                            <td className="px-4 py-3">
                              <Badge tone={getStatusBadgeTone(j.status)}>{j.status}</Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </PagePanel>

                <PagePanel title="Candidate Applications" padded={false}>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3">Candidate</th>
                          <th className="px-4 py-3">Opening</th>
                          <th className="px-4 py-3">Stage</th>
                          <th className="px-4 py-3">Offer</th>
                          <th className="px-4 py-3">Onboarding</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                        {data.applications.map((a) => (
                          <tr key={a.id}>
                            <td className="px-4 py-3">
                              <p className="font-semibold">{a.candidate_name}</p>
                              <p className="text-[11px] text-[var(--nbos-ink-muted)]">{a.candidate_email}</p>
                            </td>
                            <td className="px-4 py-3">{a.job_title}</td>
                            <td className="px-4 py-3">
                              <Badge tone={getStatusBadgeTone(a.stage)}>{a.stage}</Badge>
                            </td>
                            <td className="px-4 py-3">{a.offer_status}</td>
                            <td className="px-4 py-3">
                              {a.converted_employee_id ? (
                                <Badge tone="success">Converted</Badge>
                              ) : hasPermission("hr.recruitment.decide") &&
                                a.stage !== "rejected" &&
                                a.stage !== "withdrawn" ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => void handleHireConvert(a.id)}
                                >
                                  Hire & Onboard
                                </Button>
                              ) : (
                                "—"
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </PagePanel>
              </div>
            )}
          </>
        )}
      </div>

      <Dialog open={empModalOpen} title="Add Employee" onClose={() => setEmpModalOpen(false)}>
        <form onSubmit={(e) => void handleCreateEmployee(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="First Name" required>
              <Input
                required
                value={empForm.first_name}
                onChange={(e) => setEmpForm({ ...empForm, first_name: e.target.value })}
              />
            </FormField>
            <FormField label="Last Name">
              <Input
                value={empForm.last_name}
                onChange={(e) => setEmpForm({ ...empForm, last_name: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Work Email" required>
            <Input
              type="email"
              required
              value={empForm.work_email}
              onChange={(e) => setEmpForm({ ...empForm, work_email: e.target.value })}
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Job Title">
              <Input
                value={empForm.job_title}
                onChange={(e) => setEmpForm({ ...empForm, job_title: e.target.value })}
              />
            </FormField>
            <FormField label="Joining Date" required>
              <Input
                type="date"
                required
                value={empForm.joining_date}
                onChange={(e) => setEmpForm({ ...empForm, joining_date: e.target.value })}
              />
            </FormField>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Department">
              <Select
                value={empForm.department_id}
                onChange={(e) => setEmpForm({ ...empForm, department_id: e.target.value })}
              >
                <option value="">Unassigned</option>
                {data.orgChart.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Employment Type">
              <Select
                value={empForm.employment_type}
                onChange={(e) => setEmpForm({ ...empForm, employment_type: e.target.value })}
              >
                <option value="full_time">Full Time</option>
                <option value="part_time">Part Time</option>
                <option value="contractor">Contractor</option>
                <option value="intern">Intern</option>
              </Select>
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEmpModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Employee</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={leaveModalOpen} title="Submit Leave Request" onClose={() => setLeaveModalOpen(false)}>
        <form onSubmit={(e) => void handleCreateLeave(e)} className="space-y-4">
          <FormField label="Employee" required>
            <Select
              required
              value={leaveForm.employee_id}
              onChange={(e) => setLeaveForm({ ...leaveForm, employee_id: e.target.value })}
            >
              <option value="">Select employee...</option>
              {data.employees.map((em) => (
                <option key={em.id} value={em.id}>
                  {em.employee_code} — {em.full_name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Leave Type" required>
            <Select
              required
              value={leaveForm.leave_type_id}
              onChange={(e) => setLeaveForm({ ...leaveForm, leave_type_id: e.target.value })}
            >
              <option value="">Select leave type...</option>
              {data.leaveTypes.map((lt) => (
                <option key={lt.id} value={lt.id}>
                  {lt.name}
                </option>
              ))}
            </Select>
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Start Date" required>
              <Input
                type="date"
                required
                value={leaveForm.start_date}
                onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })}
              />
            </FormField>
            <FormField label="End Date" required>
              <Input
                type="date"
                required
                value={leaveForm.end_date}
                onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Reason">
            <Textarea
              value={leaveForm.reason}
              onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setLeaveModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Submit Request</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={jobModalOpen} title="New Job Opening" onClose={() => setJobModalOpen(false)}>
        <form onSubmit={(e) => void handleCreateJob(e)} className="space-y-4">
          <FormField label="Job Title" required>
            <Input
              required
              value={jobForm.title}
              onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })}
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Location">
              <Input
                value={jobForm.location}
                onChange={(e) => setJobForm({ ...jobForm, location: e.target.value })}
              />
            </FormField>
            <FormField label="Headcount">
              <Input
                type="number"
                min={1}
                value={jobForm.headcount}
                onChange={(e) => setJobForm({ ...jobForm, headcount: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Description">
            <Textarea
              value={jobForm.description}
              onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setJobModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Publish Opening</Button>
          </div>
        </form>
      </Dialog>
    </AppShell>
  );
}
