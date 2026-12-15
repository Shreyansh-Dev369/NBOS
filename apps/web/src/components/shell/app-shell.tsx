"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Blocks,
  Bot,
  Briefcase,
  Building2,
  CheckSquare,
  ChevronDown,
  FileSpreadsheet,
  FolderKanban,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plug,
  ScrollText,
  ShieldCheck,
  Sun,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { NbosMark } from "@/components/ui/nbos-mark";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/state-view";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { NotificationRead } from "@/lib/types";

interface NavItem {
  label: string;
  href: string;
  icon: ReactNode;
  moduleCode?: string;
  permission?: string;
}

const MODULE_NAV_ITEMS: NavItem[] = [
  {
    label: "Tasks",
    href: "/app/tasks",
    icon: <CheckSquare className="h-4 w-4" />,
    moduleCode: "tasks",
    permission: "tasks.read",
  },
  {
    label: "CRM",
    href: "/app/modules/crm",
    icon: <Briefcase className="h-4 w-4" />,
    moduleCode: "crm",
    permission: "crm.read",
  },
  {
    label: "ERP Core",
    href: "/app/modules/erp_core",
    icon: <Layers className="h-4 w-4" />,
    moduleCode: "erp_core",
    permission: "erp_core.read",
  },
  {
    label: "Finance",
    href: "/app/modules/finance",
    icon: <FileSpreadsheet className="h-4 w-4" />,
    moduleCode: "finance",
    permission: "finance.read",
  },
  {
    label: "Projects",
    href: "/app/modules/projects",
    icon: <FolderKanban className="h-4 w-4" />,
    moduleCode: "projects",
    permission: "projects.read",
  },
  {
    label: "AI Layer",
    href: "/app/modules/ai_assistant",
    icon: <Bot className="h-4 w-4" />,
    moduleCode: "ai_assistant",
    permission: "ai.use",
  },
];

const ADMIN_NAV_ITEMS: NavItem[] = [
  {
    label: "Modules",
    href: "/app/modules",
    icon: <Blocks className="h-4 w-4" />,
    permission: "modules.read",
  },
  {
    label: "Team & Invites",
    href: "/app/team",
    icon: <Users className="h-4 w-4" />,
    permission: "members.read",
  },
  {
    label: "Roles & RBAC",
    href: "/app/roles",
    icon: <ShieldCheck className="h-4 w-4" />,
    permission: "roles.read",
  },
  {
    label: "Audit Trail",
    href: "/app/audit",
    icon: <ScrollText className="h-4 w-4" />,
    permission: "audit.read",
  },
  {
    label: "Integrations & AI",
    href: "/app/integrations",
    icon: <Plug className="h-4 w-4" />,
    permission: "integrations.read",
  },
];

function subscribeTheme(onChange: () => void): () => void {
  window.addEventListener("nbos-theme-change", onChange);
  return () => window.removeEventListener("nbos-theme-change", onChange);
}

function getThemeSnapshot(): "light" | "dark" {
  if (typeof window === "undefined") return "light";
  return localStorage.getItem("nbos-theme") === "dark" ? "dark" : "light";
}

function getServerThemeSnapshot(): "light" | "dark" {
  return "light";
}

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    loading,
    user,
    memberships,
    activeMembership,
    hasPermission,
    isModuleEnabled,
    switchOrganization,
    logout,
  } = useAuth();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRead[]>([]);
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );

  useEffect(() => {
    if (theme === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
  }, [theme]);

  const toggleTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    localStorage.setItem("nbos-theme", next);
    window.dispatchEvent(new Event("nbos-theme-change"));
  };

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    } else if (!loading && user && memberships.length === 0) {
      router.replace("/onboarding");
    }
  }, [loading, user, memberships.length, router]);

  useEffect(() => {
    if (!activeMembership || !hasPermission("notifications.read")) return;
    let cancelled = false;
    apiFetch<NotificationRead[]>(
      `/api/v1/organizations/${activeMembership.organization_id}/notifications`
    )
      .then((rows) => {
        if (!cancelled) setNotifications(rows);
      })
      .catch(() => {
        // Ignore transient notification fetch failures
      });
    return () => {
      cancelled = true;
    };
  }, [activeMembership, hasPermission]);

  const markRead = async (id: string) => {
    if (!activeMembership) return;
    await apiFetch<NotificationRead>(
      `/api/v1/organizations/${activeMembership.organization_id}/notifications/${id}/read`,
      { method: "POST" }
    );
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n))
    );
  };

  if (loading || !user || !activeMembership) {
    return (
      <div className="min-h-screen bg-[var(--nbos-bg-canvas)] p-8">
        <LoadingState label="Verifying workspace session..." />
      </div>
    );
  }

  const visibleModuleNav = MODULE_NAV_ITEMS.filter(
    (item) =>
      (!item.moduleCode || isModuleEnabled(item.moduleCode)) &&
      (!item.permission || hasPermission(item.permission))
  );
  const visibleAdminNav = ADMIN_NAV_ITEMS.filter(
    (item) => !item.permission || hasPermission(item.permission)
  );
  const unreadCount = notifications.filter((n) => !n.read_at).length;

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-[var(--nbos-surface-1)]">
      <div className="space-y-5 p-4">
        {/* Brand header */}
        <div className="flex items-center justify-between border-b border-[var(--nbos-border-subtle)] pb-4">
          <Link
            href="/app"
            className="flex items-center gap-2.5 text-[var(--nbos-ink-primary)]"
          >
            <NbosMark size={22} />
            <div>
              <span className="block text-sm font-semibold tracking-tight">
                NBOS
              </span>
              <span className="nbos-mono block text-[10px] uppercase tracking-[0.08em] text-[var(--nbos-ink-muted)]">
                CORE v1.0
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="rounded p-1 text-[var(--nbos-ink-muted)] hover:bg-[var(--nbos-surface-2)] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Organization Switcher */}
        <div className="space-y-1.5">
          <label
            htmlFor="org-switcher"
            className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--nbos-ink-muted)]"
          >
            <Building2 className="h-3 w-3" />
            Workspace
          </label>
          <div className="relative">
            <select
              id="org-switcher"
              value={activeMembership.organization_id}
              onChange={(e) => {
                void switchOrganization(e.target.value);
              }}
              className="nbos-focusable w-full appearance-none rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-2)] py-1.5 pl-2.5 pr-8 text-xs font-medium text-[var(--nbos-ink-primary)]"
            >
              {memberships.map((m) => (
                <option key={m.organization_id} value={m.organization_id}>
                  {m.organization_name} ({m.role_name})
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-2 h-3.5 w-3.5 text-[var(--nbos-ink-muted)]" />
          </div>
          <Link
            href="/onboarding"
            className="inline-block text-[11px] font-medium text-[var(--nbos-accent)] hover:underline"
          >
            + New organization
          </Link>
        </div>

        {/* Overview */}
        <nav aria-label="Workspace navigation" className="space-y-5">
          <div className="space-y-1">
            <Link
              href="/app"
              onClick={() => setMobileNavOpen(false)}
              className={`flex items-center gap-2.5 rounded-[var(--nbos-radius-sm)] px-2.5 py-2 text-sm transition-colors ${
                pathname === "/app"
                  ? "bg-[var(--nbos-accent-tint)] font-medium text-[var(--nbos-accent)]"
                  : "text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-surface-2)] hover:text-[var(--nbos-ink-primary)]"
              }`}
            >
              <LayoutDashboard className="h-4 w-4" />
              Overview
            </Link>
          </div>

          {/* Enabled Modules */}
          <div className="space-y-1">
            <p className="px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--nbos-ink-muted)]">
              Enabled Modules
            </p>
            {visibleModuleNav.length === 0 ? (
              <p className="px-2.5 py-1.5 text-xs text-[var(--nbos-ink-muted)]">
                No permitted modules enabled.
              </p>
            ) : (
              visibleModuleNav.map((item) => {
                const active =
                  pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileNavOpen(false)}
                    className={`flex items-center gap-2.5 rounded-[var(--nbos-radius-sm)] px-2.5 py-2 text-sm transition-colors ${
                      active
                        ? "bg-[var(--nbos-accent-tint)] font-medium text-[var(--nbos-accent)]"
                        : "text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-surface-2)] hover:text-[var(--nbos-ink-primary)]"
                    }`}
                  >
                    {item.icon}
                    {item.label}
                  </Link>
                );
              })
            )}
          </div>

          {/* Administration */}
          {visibleAdminNav.length > 0 && (
            <div className="space-y-1">
              <p className="px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--nbos-ink-muted)]">
                Governance
              </p>
              {visibleAdminNav.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileNavOpen(false)}
                    className={`flex items-center gap-2.5 rounded-[var(--nbos-radius-sm)] px-2.5 py-2 text-sm transition-colors ${
                      active
                        ? "bg-[var(--nbos-accent-tint)] font-medium text-[var(--nbos-accent)]"
                        : "text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-surface-2)] hover:text-[var(--nbos-ink-primary)]"
                    }`}
                  >
                    {item.icon}
                    {item.label}
                  </Link>
                );
              })}
            </div>
          )}
        </nav>
      </div>

      {/* User Footer */}
      <div className="border-t border-[var(--nbos-border-subtle)] p-4">
        <div className="mb-3 space-y-0.5">
          <p className="truncate text-xs font-medium text-[var(--nbos-ink-primary)]">
            {user.full_name}
          </p>
          <p className="truncate text-[11px] text-[var(--nbos-ink-muted)]">
            {user.email}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          className="w-full justify-start"
          onClick={() => {
            void logout().then(() => router.push("/login"));
          }}
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--nbos-bg-canvas)] text-[var(--nbos-ink-primary)]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-[var(--nbos-border-subtle)] lg:block">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 border-r border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)]">
            {renderSidebarContent()}
          </div>
          <div
            className="flex-1 bg-black/40"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="nbos-focusable rounded p-1.5 text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-surface-2)] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-[var(--nbos-ink-muted)]">
              <span className="font-medium text-[var(--nbos-ink-primary)]">
                {activeMembership.organization_name}
              </span>
              <span>/</span>
              <span>{title}</span>
            </div>
          </div>

          <div className="relative flex items-center gap-2">
            <Badge tone="neutral">{activeMembership.role_name}</Badge>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="nbos-focusable rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-1.5 text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-surface-2)] cursor-pointer"
            >
              {theme === "light" ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setNotifOpen((o) => !o)}
              aria-label="Workspace notifications"
              className="nbos-focusable relative rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-1.5 text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-surface-2)] cursor-pointer"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--nbos-accent)] px-1 text-[10px] font-semibold text-[var(--nbos-accent-contrast)]">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-11 z-40 w-80 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] shadow-lg">
                <div className="flex items-center justify-between border-b border-[var(--nbos-border-subtle)] px-4 py-2.5">
                  <span className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                    Notifications
                  </span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-xs text-[var(--nbos-ink-muted)] hover:text-[var(--nbos-ink-primary)]"
                  >
                    Close
                  </button>
                </div>
                <div className="max-h-72 divide-y divide-[var(--nbos-border-subtle)] overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="p-4 text-xs text-[var(--nbos-ink-muted)]">
                      No workspace notifications.
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <div key={n.id} className="space-y-1 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-medium text-[var(--nbos-ink-primary)]">
                            {n.title}
                          </p>
                          {!n.read_at && (
                            <button
                              type="button"
                              onClick={() => void markRead(n.id)}
                              className="shrink-0 text-[11px] font-medium text-[var(--nbos-accent)] hover:underline"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                        {n.body && (
                          <p className="text-xs text-[var(--nbos-ink-muted)]">
                            {n.body}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          <div className="mb-6 flex flex-col justify-between gap-4 border-b border-[var(--nbos-border-subtle)] pb-5 sm:flex-row sm:items-end">
            <div className="space-y-1">
              <h1 className="text-xl font-semibold tracking-tight text-[var(--nbos-ink-primary)] sm:text-2xl">
                {title}
              </h1>
              {subtitle && (
                <p className="text-sm text-[var(--nbos-ink-secondary)]">
                  {subtitle}
                </p>
              )}
            </div>
            {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
