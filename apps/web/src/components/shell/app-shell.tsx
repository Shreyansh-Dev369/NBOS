"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Blocks,
  BookOpen,
  Bot,
  Briefcase,
  CheckSquare,
  ChevronDown,
  FileSpreadsheet,
  FolderKanban,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BrandBadge } from "@/components/brand";
import { LayoutContainer, WorkspacePageHeader } from "@/components/layout";
import { ModuleNavItem, OrganizationSwitcher } from "@/components/product";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { CommandMenu, type CommandMenuItem } from "@/components/ui/command-menu";
import { LoadingState } from "@/components/ui/state-view";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import type { NotificationRead } from "@/lib/types";

interface NavItem {
  label: string;
  href: string;
  icon: ReactNode;
  moduleCode?: string;
  permission?: string;
  exact?: boolean;
  keywords?: string;
}

const CORE_NAV_ITEMS: NavItem[] = [
  {
    label: "Overview",
    href: "/app",
    exact: true,
    icon: <LayoutDashboard className="h-4 w-4 shrink-0" />,
    keywords: "dashboard summary home kpi",
  },
  {
    label: "AI Assistant",
    href: "/app/ai",
    exact: true,
    icon: <Bot className="h-4 w-4 shrink-0" />,
    moduleCode: "ai_assistant",
    permission: "ai.use",
    keywords: "chat assistant intelligence copilot",
  },
  {
    label: "Knowledge",
    href: "/app/ai/knowledge",
    icon: <BookOpen className="h-4 w-4 shrink-0" />,
    moduleCode: "ai_assistant",
    permission: "ai.use",
    keywords: "rag documents pdf collections upload",
  },
];

const MODULE_NAV_ITEMS: NavItem[] = [
  {
    label: "CRM",
    href: "/app/crm",
    icon: <Briefcase className="h-4 w-4 shrink-0" />,
    moduleCode: "crm",
    permission: "crm.read",
    keywords: "leads deals pipeline contacts companies",
  },
  {
    label: "ERP",
    href: "/app/erp",
    icon: <Layers className="h-4 w-4 shrink-0" />,
    moduleCode: "erp_core",
    permission: "erp_core.read",
    keywords: "products sku inventory customers vendors sales purchases",
  },
  {
    label: "Finance",
    href: "/app/finance",
    icon: <FileSpreadsheet className="h-4 w-4 shrink-0" />,
    moduleCode: "finance",
    permission: "finance.read",
    keywords: "invoices payments expenses cashflow ledger",
  },
  {
    label: "Projects",
    href: "/app/projects",
    icon: <FolderKanban className="h-4 w-4 shrink-0" />,
    moduleCode: "projects",
    permission: "projects.read",
    keywords: "milestones progress deliverables",
  },
  {
    label: "Tasks",
    href: "/app/tasks",
    icon: <CheckSquare className="h-4 w-4 shrink-0" />,
    moduleCode: "tasks",
    permission: "tasks.read",
    keywords: "kanban list todo overdue assignments",
  },
];

const ADMIN_NAV_ITEMS: NavItem[] = [
  {
    label: "Team",
    href: "/app/team",
    icon: <Users className="h-4 w-4 shrink-0" />,
    permission: "members.read",
    keywords: "members invitations roles",
  },
  {
    label: "Integrations",
    href: "/app/integrations",
    icon: <Plug className="h-4 w-4 shrink-0" />,
    permission: "integrations.read",
    keywords: "connectors ai provider smtp mcp",
  },
  {
    label: "Modules",
    href: "/app/modules",
    icon: <Blocks className="h-4 w-4 shrink-0" />,
    permission: "modules.read",
    keywords: "enable disable registry",
  },
  {
    label: "Roles & RBAC",
    href: "/app/roles",
    icon: <ShieldCheck className="h-4 w-4 shrink-0" />,
    permission: "roles.read",
    keywords: "permissions matrix security",
  },
  {
    label: "Audit Trail",
    href: "/app/audit",
    icon: <ScrollText className="h-4 w-4 shrink-0" />,
    permission: "audit.read",
    keywords: "security events logs history",
  },
  {
    label: "Settings",
    href: "/app/settings",
    icon: <Settings className="h-4 w-4 shrink-0" />,
    permission: "org.read",
    keywords: "organization profile currency timezone",
  },
];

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
  const { theme, toggleTheme } = useTheme();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRead[]>([]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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
      prev.map((n) =>
        n.id === id ? { ...n, read_at: new Date().toISOString() } : n
      )
    );
  };

  const visibleCoreNav = useMemo(
    () =>
      CORE_NAV_ITEMS.filter(
        (item) =>
          (!item.moduleCode || isModuleEnabled(item.moduleCode)) &&
          (!item.permission || hasPermission(item.permission))
      ),
    [hasPermission, isModuleEnabled]
  );

  const visibleModuleNav = useMemo(
    () =>
      MODULE_NAV_ITEMS.filter(
        (item) =>
          (!item.moduleCode || isModuleEnabled(item.moduleCode)) &&
          (!item.permission || hasPermission(item.permission))
      ),
    [hasPermission, isModuleEnabled]
  );

  const visibleAdminNav = useMemo(
    () =>
      ADMIN_NAV_ITEMS.filter(
        (item) => !item.permission || hasPermission(item.permission)
      ),
    [hasPermission]
  );

  const canInspectDesignSystem =
    hasPermission("org.update") ||
    hasPermission("modules.configure") ||
    hasPermission("roles.manage");

  const commandItems = useMemo<CommandMenuItem[]>(() => {
    const items: CommandMenuItem[] = [
      ...visibleCoreNav,
      ...visibleModuleNav,
      ...visibleAdminNav,
    ].map((nav) => ({
      id: nav.href,
      label: nav.label,
      group: nav.moduleCode ? "Module" : "Workspace",
      subtitle: nav.href,
      icon: <span className="text-[var(--nbos-accent)]">{nav.icon}</span>,
      onSelect: () => router.push(nav.href),
    }));

    if (isModuleEnabled("ai_assistant") && hasPermission("ai.use")) {
      items.push({
        id: "/app/ai/actions",
        label: "AI Action Approvals",
        group: "AI",
        subtitle: "/app/ai/actions",
        icon: <ShieldCheck className="h-4 w-4 text-[var(--nbos-accent)]" />,
        onSelect: () => router.push("/app/ai/actions"),
      });
      if (hasPermission("ai.usage.read")) {
        items.push({
          id: "/app/ai/usage",
          label: "AI Usage & Quotas",
          group: "AI",
          subtitle: "/app/ai/usage",
          icon: <Bot className="h-4 w-4 text-[var(--nbos-accent)]" />,
          onSelect: () => router.push("/app/ai/usage"),
        });
      }
    }

    if (hasPermission("notifications.read")) {
      items.push({
        id: "/app/notifications",
        label: "Notifications Inbox",
        group: "Workspace",
        subtitle: "/app/notifications",
        icon: <Bell className="h-4 w-4 text-[var(--nbos-accent)]" />,
        onSelect: () => router.push("/app/notifications"),
      });
    }

    if (canInspectDesignSystem) {
      items.push({
        id: "/app/design-system",
        label: "Design System Inspector",
        group: "System",
        subtitle: "/app/design-system",
        icon: <Palette className="h-4 w-4 text-[var(--nbos-accent)]" />,
        onSelect: () => router.push("/app/design-system"),
      });
    }

    return items;
  }, [
    visibleCoreNav,
    visibleModuleNav,
    visibleAdminNav,
    hasPermission,
    isModuleEnabled,
    canInspectDesignSystem,
    router,
  ]);

  if (loading || !user || !activeMembership) {
    return (
      <div className="min-h-screen bg-[var(--nbos-bg-canvas)] p-8">
        <LoadingState label="Verifying workspace session..." />
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !n.read_at).length;

  const isNavItemActive = (item: NavItem) => {
    if (item.exact) return pathname === item.href;
    if (item.href === "/app/ai") return pathname === "/app/ai";
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const renderNavLink = (item: NavItem, collapsed: boolean) => (
    <ModuleNavItem
      key={item.href}
      href={item.href}
      label={item.label}
      icon={item.icon}
      active={isNavItemActive(item)}
      collapsed={collapsed}
      onClick={() => setMobileNavOpen(false)}
    />
  );

  const renderSidebarContent = (collapsed: boolean, isMobile = false) => (
    <div className="flex h-full flex-col justify-between bg-[var(--nbos-shell-bg)] text-[var(--nbos-shell-ink)]">
      <div className="space-y-5 p-3.5">
        {/* Brand Badge + Collapse */}
        <div className="flex items-center justify-between gap-2 px-1 pt-1">
          <Link
            href="/app"
            onClick={() => setMobileNavOpen(false)}
            className="nbos-focusable flex items-center gap-2.5 rounded-[var(--nbos-radius-sm)]"
          >
            <BrandBadge size={36} inverted />
            {!collapsed && (
              <div className="leading-none">
                <span className="block text-sm font-extrabold tracking-[-0.02em] text-[var(--nbos-shell-ink)]">
                  NBOS
                </span>
                <span className="nbos-mono mt-1 block text-[10px] uppercase tracking-[0.06em] text-[var(--nbos-shell-muted)]">
                  Business OS
                </span>
              </div>
            )}
          </Link>

          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="nbos-focusable rounded p-1.5 text-[var(--nbos-shell-muted)] hover:bg-[var(--nbos-shell-elevated)] hover:text-[var(--nbos-shell-ink)] cursor-pointer"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="nbos-focusable hidden rounded p-1.5 text-[var(--nbos-shell-muted)] hover:bg-[var(--nbos-shell-elevated)] hover:text-[var(--nbos-shell-ink)] lg:inline-flex cursor-pointer"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          )}
        </div>

        {/* Workspace Switcher */}
        {!collapsed && (
          <OrganizationSwitcher
            id={isMobile ? "org-switcher-mobile" : "org-switcher"}
            organizations={memberships}
            activeOrganizationId={activeMembership.organization_id}
            onSelect={(id) => void switchOrganization(id)}
            onNavigate={() => setMobileNavOpen(false)}
          />
        )}

        {/* Primary Workspace Navigation */}
        <nav aria-label="Workspace navigation" className="space-y-5">
          <div className="space-y-1">
            {visibleCoreNav.map((item) => renderNavLink(item, collapsed))}
          </div>

          <div className="space-y-1">
            {!collapsed && (
              <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--nbos-shell-muted)]">
                Modules
              </p>
            )}
            {visibleModuleNav.length === 0 ? (
              !collapsed && (
                <p className="px-3 py-1.5 text-xs text-[var(--nbos-shell-muted)]">
                  No permitted modules enabled.
                </p>
              )
            ) : (
              visibleModuleNav.map((item) => renderNavLink(item, collapsed))
            )}
          </div>

          {visibleAdminNav.length > 0 && (
            <div className="space-y-1">
              {!collapsed && (
                <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--nbos-shell-muted)]">
                  Workspace
                </p>
              )}
              {visibleAdminNav.map((item) => renderNavLink(item, collapsed))}
            </div>
          )}
        </nav>
      </div>

      {/* Sidebar Footer */}
      <div className="border-t border-[var(--nbos-shell-border)] p-3.5">
        {!collapsed && (
          <div className="mb-3 px-1">
            <p className="truncate text-xs font-semibold text-[var(--nbos-shell-ink)]">
              {user.full_name}
            </p>
            <p className="truncate text-[11px] text-[var(--nbos-shell-muted)]">
              {user.email}
            </p>
          </div>
        )}
        <button
          type="button"
          title="Sign out"
          onClick={() => {
            void logout().then(() => router.push("/login"));
          }}
          className={`nbos-focusable flex w-full items-center gap-2.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] px-3 py-2 text-xs font-semibold text-[var(--nbos-shell-ink)] transition-colors hover:bg-[var(--nbos-shell-border)] cursor-pointer ${
            collapsed ? "justify-center px-2" : ""
          }`}
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          {!collapsed && <span>Sign out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--nbos-shell-bg)] text-[var(--nbos-ink-primary)]">
      {/* Desktop Dark Obsidian Sidebar */}
      <aside
        className={`hidden shrink-0 transition-[width] duration-[var(--nbos-duration-standard)] lg:block ${
          sidebarCollapsed
            ? "w-[var(--nbos-sidebar-collapsed)]"
            : "w-[var(--nbos-sidebar-width)]"
        }`}
      >
        <div className="sticky top-0 h-screen overflow-y-auto">
          {renderSidebarContent(sidebarCollapsed, false)}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-[var(--nbos-z-drawer)] flex lg:hidden">
          <div className="nbos-animate-in w-72 overflow-y-auto border-r border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-bg)]">
            {renderSidebarContent(false, true)}
          </div>
          <div
            className="flex-1 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      {/* Primary Light Workspace Canvas Framed Inside the OS Shell */}
      <div className="flex min-w-0 flex-1 flex-col bg-[var(--nbos-bg-canvas)] lg:my-2.5 lg:mr-2.5 lg:overflow-hidden lg:rounded-[var(--nbos-radius-xl)] lg:border lg:border-[var(--nbos-border-subtle)] lg:shadow-[var(--nbos-shadow-frame)]">
        {/* Compact Workspace Top Header */}
        <header className="sticky top-0 z-[var(--nbos-z-header)] flex h-[var(--nbos-header-height)] items-center justify-between gap-3 border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="nbos-focusable rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-2 text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] lg:hidden cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--nbos-ink-muted)]">
              <span className="truncate font-bold text-[var(--nbos-ink-primary)]">
                {activeMembership.organization_name}
              </span>
              <span>/</span>
              <span className="truncate font-medium text-[var(--nbos-ink-secondary)]">
                {title}
              </span>
            </div>
          </div>

          {/* Right Header Controls */}
          <div className="relative flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search workspace"
              className="nbos-focusable inline-flex h-9 items-center gap-2 rounded-full border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] px-3 text-xs font-medium text-[var(--nbos-ink-secondary)] transition-colors hover:border-[var(--nbos-border-strong)] hover:text-[var(--nbos-ink-primary)] cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="nbos-mono hidden rounded bg-[var(--nbos-surface-1)] px-1.5 py-0.5 text-[10px] text-[var(--nbos-ink-muted)] md:inline">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="nbos-focusable inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-secondary)] transition-colors hover:bg-[var(--nbos-hover-bg)] cursor-pointer"
            >
              {theme === "light" ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setProfileOpen(false);
                setNotifOpen((o) => !o);
              }}
              aria-label="Workspace notifications"
              className="nbos-focusable relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-secondary)] transition-colors hover:bg-[var(--nbos-hover-bg)] cursor-pointer"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--nbos-accent)] px-1 text-[10px] font-bold text-[var(--nbos-accent-contrast)]">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* User Profile Pill */}
            <button
              type="button"
              onClick={() => {
                setNotifOpen(false);
                setProfileOpen((o) => !o);
              }}
              aria-label="Account menu"
              className="nbos-focusable inline-flex h-9 items-center gap-2 rounded-full border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] py-1 pl-1 pr-2.5 text-xs transition-colors hover:border-[var(--nbos-border-strong)] cursor-pointer"
            >
              <Avatar name={user.full_name} size="sm" />
              <span className="hidden max-w-[110px] truncate font-semibold text-[var(--nbos-ink-primary)] sm:inline">
                {user.full_name}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-[var(--nbos-ink-muted)]" />
            </button>

            {/* Notifications Popover */}
            {notifOpen && (
              <div className="nbos-animate-dialog absolute right-0 top-11 z-[var(--nbos-z-dropdown)] w-80 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] shadow-[var(--nbos-shadow-popover)]">
                <div className="flex items-center justify-between border-b border-[var(--nbos-border-subtle)] px-4 py-3">
                  <span className="text-xs font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                    Notifications
                  </span>
                  <div className="flex items-center gap-3">
                    {hasPermission("notifications.read") && (
                      <Link
                        href="/app/notifications"
                        onClick={() => setNotifOpen(false)}
                        className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
                      >
                        Inbox
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-[var(--nbos-ink-muted)] hover:text-[var(--nbos-ink-primary)] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
                <div className="max-h-72 divide-y divide-[var(--nbos-border-subtle)] overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="p-4 text-xs text-[var(--nbos-ink-muted)]">
                      No workspace notifications.
                    </p>
                  ) : (
                    notifications.slice(0, 6).map((n) => (
                      <div key={n.id} className="space-y-1 p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-[var(--nbos-ink-primary)]">
                            {n.title}
                          </p>
                          {!n.read_at && (
                            <button
                              type="button"
                              onClick={() => void markRead(n.id)}
                              className="shrink-0 text-[11px] font-semibold text-[var(--nbos-accent)] hover:underline cursor-pointer"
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

            {/* Profile Popover */}
            {profileOpen && (
              <div className="nbos-animate-dialog absolute right-0 top-11 z-[var(--nbos-z-dropdown)] w-64 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-3 shadow-[var(--nbos-shadow-popover)]">
                <div className="border-b border-[var(--nbos-border-subtle)] pb-2.5">
                  <p className="truncate text-xs font-bold text-[var(--nbos-ink-primary)]">
                    {user.full_name}
                  </p>
                  <p className="truncate text-[11px] text-[var(--nbos-ink-muted)]">
                    {user.email}
                  </p>
                  <div className="mt-2">
                    <Badge tone="accent">{activeMembership.role_name}</Badge>
                  </div>
                </div>
                <div className="mt-2 space-y-1 text-xs">
                  {hasPermission("org.read") && (
                    <Link
                      href="/app/settings"
                      onClick={() => setProfileOpen(false)}
                      className="block rounded-[var(--nbos-radius-sm)] px-2.5 py-2 font-medium text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)]"
                    >
                      Workspace settings
                    </Link>
                  )}
                  {canInspectDesignSystem && (
                    <Link
                      href="/app/design-system"
                      onClick={() => setProfileOpen(false)}
                      className="block rounded-[var(--nbos-radius-sm)] px-2.5 py-2 font-medium text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)]"
                    >
                      Design system inspector
                    </Link>
                  )}
                  <Link
                    href="/onboarding"
                    onClick={() => setProfileOpen(false)}
                    className="block rounded-[var(--nbos-radius-sm)] px-2.5 py-2 font-medium text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)]"
                  >
                    Create or join workspace
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      void logout().then(() => router.push("/login"));
                    }}
                    className="w-full rounded-[var(--nbos-radius-sm)] px-2.5 py-2 text-left font-medium text-[var(--nbos-danger)] hover:bg-[var(--nbos-danger-tint)] cursor-pointer"
                  >
                    Sign out
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Main Workspace Page Content */}
        <main className="flex-1 py-6 lg:py-8">
          <LayoutContainer variant="workspace">
            <WorkspacePageHeader
              title={title}
              subtitle={subtitle}
              actions={actions}
            />
            {children}
          </LayoutContainer>
        </main>
      </div>

      {/* Workspace Quick Command Menu */}
      <CommandMenu
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="Jump to Workspace Route"
        description="Search enabled modules and permitted workspace views."
        placeholder="Type a module or route (e.g. CRM, Finance, Tasks, Settings)..."
        items={commandItems}
      />
    </div>
  );
}
