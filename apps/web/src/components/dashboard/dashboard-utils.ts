import type { DashboardSummaryRead } from "@/lib/types";

export type DashboardLens =
  | "executive"
  | "finance"
  | "sales"
  | "delivery"
  | "contributor";

export function resolveDashboardLens({
  hasPermission,
  isModuleEnabled,
}: {
  hasPermission: (code: string) => boolean;
  isModuleEnabled: (code: string) => boolean;
}): { lens: DashboardLens; label: string; description: string } {
  const canFin = isModuleEnabled("finance") && hasPermission("finance.read");
  const canCrm = isModuleEnabled("crm") && hasPermission("crm.read");
  const canProj = isModuleEnabled("projects") && hasPermission("projects.read");
  const isAdmin =
    hasPermission("org.update") ||
    hasPermission("audit.read") ||
    hasPermission("roles.manage");

  if (isAdmin || (canFin && (canCrm || canProj))) {
    return {
      lens: "executive",
      label: "Executive View",
      description:
        "Cross-module financial health, commercial pipeline, delivery progress, and operational governance.",
    };
  }
  if (canFin) {
    return {
      lens: "finance",
      label: "Finance Operations View",
      description:
        "Cash flow, outstanding receivables, overdue invoices, and recent ledger entries.",
    };
  }
  if (canCrm && !hasPermission("projects.manage")) {
    return {
      lens: "sales",
      label: "Sales & Pipeline View",
      description:
        "Active deal pipeline, inbound leads, customer follow-ups, and linked tasks.",
    };
  }
  if (canProj && hasPermission("projects.manage")) {
    return {
      lens: "delivery",
      label: "Delivery & Operations View",
      description:
        "Active project delivery, upcoming milestones, team task backlog, and overdue items.",
    };
  }
  return {
    lens: "contributor",
    label: "Personal Workspace View",
    description:
      "Assigned tasks, upcoming deadlines, accessible projects, and recent operational updates.",
  };
}

export function getTimeGreeting(fullName: string): string {
  const hour = new Date().getHours();
  const part =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const first = fullName.trim().split(/\s+/)[0] || "";
  return first ? `${part}, ${first}.` : `${part}.`;
}

export type DatePresetKey = "all" | "30d" | "month" | "qtd";

export function formatLocalDateKey(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function computeDatePreset(preset: DatePresetKey): {
  dateFrom: string;
  dateTo: string;
} {
  if (preset === "all") return { dateFrom: "", dateTo: "" };
  const now = new Date();
  const to = formatLocalDateKey(now);

  if (preset === "30d") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30);
    return { dateFrom: formatLocalDateKey(start), dateTo: to };
  }
  if (preset === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { dateFrom: formatLocalDateKey(start), dateTo: to };
  }
  // QTD
  const qMonth = Math.floor(now.getMonth() / 3) * 3;
  const start = new Date(now.getFullYear(), qMonth, 1);
  return { dateFrom: formatLocalDateKey(start), dateTo: to };
}

export function hasAnyDashboardMetrics(summary: DashboardSummaryRead | null): boolean {
  if (!summary) return false;
  return Boolean(
    summary.tasks ||
      summary.crm ||
      summary.erp ||
      summary.finance ||
      summary.projects
  );
}
