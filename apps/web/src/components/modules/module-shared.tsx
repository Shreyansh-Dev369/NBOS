"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Lock, Settings, ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { AppShell } from "@/components/shell/app-shell";
import { Button } from "@/components/ui/button";
import { EmptyState, LoadingState } from "@/components/ui/state-view";
import type { Badge } from "@/components/ui/badge";

export type AppBadgeTone = NonNullable<Parameters<typeof Badge>[0]["tone"]>;

/**
 * Formats a Decimal-like numeric string cleanly with grouping and fixed scale
 * without using IEEE-754 floating-point arithmetic.
 */
export function formatDecimalString(
  raw: string | number | null | undefined,
  decimals = 2
): string {
  if (raw === null || raw === undefined || raw === "") {
    return (0).toFixed(decimals);
  }
  const str = String(raw).trim();
  const neg = str.startsWith("-");
  const unsigned = neg ? str.slice(1) : str;
  const parts = unsigned.split(".");
  const rawInt = (parts[0] ?? "0").replace(/[^0-9]/g, "") || "0";
  const intTrimmed = rawInt.replace(/^0+(?=\d)/, "");
  const intGrouped = intTrimmed.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (decimals <= 0) {
    return `${neg ? "-" : ""}${intGrouped}`;
  }
  const fracRaw = (parts[1] ?? "").replace(/[^0-9]/g, "");
  const fracPadded = fracRaw.padEnd(decimals, "0").slice(0, decimals);
  return `${neg ? "-" : ""}${intGrouped}.${fracPadded}`;
}

export function formatMoney(
  raw: string | number | null | undefined,
  currency = "USD",
  decimals = 2
): string {
  const code = (currency || "USD").toUpperCase();
  return `${code} ${formatDecimalString(raw, decimals)}`;
}

/**
 * Sums Decimal strings accurately via integer BigInt scaling (default scale = 2).
 */
export function sumDecimalStrings(
  values: readonly (string | null | undefined)[],
  scale = 2
): string {
  const multiplier = BigInt(10 ** scale);
  let total = BigInt(0);
  for (const val of values) {
    if (!val) continue;
    const cleaned = val.trim();
    if (!cleaned) continue;
    const neg = cleaned.startsWith("-");
    const unsigned = neg ? cleaned.slice(1) : cleaned;
    const [intPart = "0", fracPart = ""] = unsigned.split(".");
    const intDigits = intPart.replace(/[^0-9]/g, "") || "0";
    const fracDigits = fracPart
      .replace(/[^0-9]/g, "")
      .padEnd(scale, "0")
      .slice(0, scale);
    const scaled =
      BigInt(intDigits) * multiplier + BigInt(fracDigits || "0");
    total += neg ? -scaled : scaled;
  }
  const isNeg = total < BigInt(0);
  const absTotal = isNeg ? -total : total;
  const intOut = (absTotal / multiplier).toString();
  const fracOut = (absTotal % multiplier).toString().padStart(scale, "0");
  return `${isNeg ? "-" : ""}${intOut}.${fracOut}`;
}

export function formatDisplayDate(value: string | null | undefined): string {
  if (!value) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toISOString().slice(0, 10);
}

export function formatDisplayDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return `${parsed.toISOString().slice(0, 10)} ${parsed
    .toISOString()
    .slice(11, 16)} UTC`;
}

export function isPastDate(value: string | null | undefined): boolean {
  if (!value) return false;
  const ts = new Date(value).getTime();
  return !Number.isNaN(ts) && ts < Date.now();
}

export function getStatusBadgeTone(status: string): AppBadgeTone {
  const s = status.toLowerCase();
  if (
    [
      "won",
      "paid",
      "fulfilled",
      "received",
      "active",
      "converted",
      "completed",
    ].includes(s)
  ) {
    return "success";
  }
  if (
    [
      "lost",
      "void",
      "cancelled",
      "disqualified",
      "overdue",
      "inactive",
      "blocked",
      "urgent",
    ].includes(s)
  ) {
    return "danger";
  }
  if (
    [
      "partially_paid",
      "qualified",
      "confirmed",
      "draft",
      "unbilled",
      "partial",
      "in_review",
      "on_hold",
      "high",
    ].includes(s)
  ) {
    return "warning";
  }
  if (
    [
      "issued",
      "contacted",
      "new",
      "open",
      "planned",
      "in_progress",
      "invoiced",
      "income",
      "medium",
    ].includes(s)
  ) {
    return "info";
  }
  return "neutral";
}

export function ModuleAccessGuard({
  moduleCode,
  moduleName,
  permission,
  loadingLabel = "Loading module workspace...",
  children,
}: {
  moduleCode?: string;
  moduleName: string;
  permission: string;
  loadingLabel?: string;
  children: ReactNode;
}) {
  const { loading, isModuleEnabled, hasPermission } = useAuth();

  if (loading) {
    return (
      <AppShell title={moduleName}>
        <LoadingState label={loadingLabel} />
      </AppShell>
    );
  }

  if (moduleCode && !isModuleEnabled(moduleCode)) {
    const canManage = hasPermission("modules.configure");
    return (
      <AppShell title={moduleName}>
        <EmptyState
          icon={<Lock className="h-5 w-5" aria-hidden="true" />}
          title={`${moduleName} module is not enabled`}
          description={`Your organization has disabled the ${moduleName} module. Historical records remain safe in storage until an administrator enables it.`}
          action={
            canManage ? (
              <Link href="/app/modules">
                <Button variant="secondary" size="sm">
                  <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                  Manage Workspace Modules
                </Button>
              </Link>
            ) : undefined
          }
        />
      </AppShell>
    );
  }

  if (!hasPermission(permission)) {
    return (
      <AppShell title={moduleName}>
        <EmptyState
          icon={<ShieldAlert className="h-5 w-5" aria-hidden="true" />}
          title="Permission required"
          description={`Your assigned role does not include "${permission}". Contact an organization administrator if you need access to ${moduleName}.`}
        />
      </AppShell>
    );
  }

  return <>{children}</>;
}
