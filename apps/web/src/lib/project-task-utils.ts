/** Shared utilities for Project Management & Task Management (timezones, status, priority). */

import type { DateFormatPreference } from "@/lib/preferences-context";

export const PROJECT_STATUSES = [
  "planned",
  "active",
  "on_hold",
  "completed",
  "cancelled",
  "archived",
] as const;

export type ProjectStatusCode = (typeof PROJECT_STATUSES)[number];

export const TASK_STATUSES = [
  "todo",
  "in_progress",
  "in_review",
  "blocked",
  "completed",
  "cancelled",
] as const;

export type TaskStatusCode = (typeof TASK_STATUSES)[number];

export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type PriorityCode = (typeof PRIORITIES)[number];

export const VALID_PROJECT_TRANSITIONS: Record<string, readonly ProjectStatusCode[]> = {
  planned: ["active", "on_hold", "cancelled", "archived"],
  active: ["planned", "on_hold", "completed", "cancelled", "archived"],
  on_hold: ["planned", "active", "completed", "cancelled", "archived"],
  completed: ["active", "archived"],
  cancelled: ["planned", "active", "archived"],
  archived: ["planned", "active"],
};

export const VALID_TASK_TRANSITIONS: Record<string, readonly TaskStatusCode[]> = {
  todo: ["in_progress", "in_review", "blocked", "completed", "cancelled"],
  in_progress: ["todo", "in_review", "blocked", "completed", "cancelled"],
  in_review: ["todo", "in_progress", "blocked", "completed", "cancelled"],
  blocked: ["todo", "in_progress", "cancelled"],
  completed: ["todo", "in_progress", "in_review"],
  cancelled: ["todo", "in_progress"],
};

export function formatEnumLabel(value: string): string {
  return value.replace(/_/g, " ");
}

/**
 * Convert an ISO timestamp into a YYYY-MM-DD calendar date in the organization's timezone
 * so client calendars and filters never disagree with the server's org_today calculation.
 */
export function isoToOrgDateKey(
  value: string | null | undefined,
  timeZone?: string | null
): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return null;
  const tz = timeZone || "UTC";
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(dt);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) {
      return `${y}-${m}-${d}`;
    }
  } catch {
    // Fallback to UTC ISO slice if invalid IANA zone name
  }
  return dt.toISOString().slice(0, 10);
}

/**
 * Get today's YYYY-MM-DD key in the given workspace timezone.
 */
export function todayOrgDateKey(timeZone?: string | null): string {
  return isoToOrgDateKey(new Date().toISOString(), timeZone) ?? new Date().toISOString().slice(0, 10);
}

/**
 * Convert a calendar YYYY-MM-DD date string to an end-of-workday (17:00) UTC ISO string
 * inside the organization's IANA timezone, ensuring date-only inputs map to the exact same
 * calendar date on server (`org_today`) and client (`isoToOrgDateKey`).
 */
export function orgDateInputToDueIso(
  dateInput: string | null | undefined,
  timeZone?: string | null
): string | null {
  const cleaned = (dateInput ?? "").trim();
  if (!cleaned) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleaned);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const tz = timeZone || "UTC";

  // Initial UTC guess at 17:00 on the chosen date, then adjust by local tz offset at that instant
  const approxUtc = new Date(Date.UTC(year, month - 1, day, 17, 0, 0));
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(approxUtc);
    const getNum = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? "0");
    const tzYear = getNum("year");
    const tzMonth = getNum("month");
    const tzDay = getNum("day");
    const tzHour = getNum("hour") % 24;
    const tzMin = getNum("minute");
    const tzSec = getNum("second");
    const asTzUtc = Date.UTC(tzYear, tzMonth - 1, tzDay, tzHour, tzMin, tzSec);
    const offsetMs = asTzUtc - approxUtc.getTime();
    const targetUtcMs = Date.UTC(year, month - 1, day, 17, 0, 0) - offsetMs;
    return new Date(targetUtcMs).toISOString();
  } catch {
    return approxUtc.toISOString();
  }
}

export function formatOrgDisplayDate(
  value: string | null | undefined,
  dateFormat: DateFormatPreference = "iso",
  timeZone?: string | null
): string {
  const key = isoToOrgDateKey(value, timeZone);
  if (!key) return "—";
  const [yyyy, mm, dd] = key.split("-");
  if (!yyyy || !mm || !dd) return key;
  if (dateFormat === "short") {
    const dt = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), 12, 0, 0));
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(dt);
  }
  if (dateFormat === "eu") return `${dd}/${mm}/${yyyy}`;
  return key;
}
