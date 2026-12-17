"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  Bell,
  Blocks,
  Briefcase,
  CheckSquare,
  Command,
  FileSpreadsheet,
  FolderKanban,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { BrandBadge } from "@/components/brand";
import { LayoutContainer, WorkspacePageHeader } from "@/components/layout";
import { ModuleNavItem, OrganizationSwitcher } from "@/components/product";
import { GlobalSearchBox } from "@/components/shell/global-search";
import { HelpPopover } from "@/components/shell/help-popover";
import { NotificationPopover } from "@/components/shell/notification-popover";
import { ProfileMenu } from "@/components/shell/profile-menu";
import {
  QuickCreateModal,
  type QuickCreateKind,
} from "@/components/shell/quick-create-modal";
import { Breadcrumbs, type BreadcrumbItem } from "@/components/ui/breadcrumbs";
import { CommandMenu, type CommandMenuItem } from "@/components/ui/command-menu";
import { LoadingState } from "@/components/ui/state-view";
import { Tooltip } from "@/components/ui/tooltip";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  EXTRA_COMMAND_ROUTES,
  MODULE_CATALOG_META,
  NAVIGATION_REGISTRY,
  isNavItemVisible,
  isNavRouteActive,
  resolveBreadcrumbs,
  type NavRegistryItem,
} from "@/lib/navigation-registry";
import { useUserPreferences } from "@/lib/preferences-context";
import { useTheme } from "@/lib/theme-context";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function AppShell({
  title,
  subtitle,
  actions,
  breadcrumbs,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  breadcrumbs?: BreadcrumbItem[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    loading,
    switchingOrg,
    user,
    memberships,
    activeMembership,
    hasPermission,
    isModuleEnabled,
    switchOrganization,
    logout,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { prefs, updatePreferences } = useUserPreferences();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [quickCreateKind, setQuickCreateKind] = useState<QuickCreateKind | null>(null);

  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileDrawerRef = useRef<HTMLDivElement>(null);

  const sidebarCollapsed = prefs.sidebarCollapsed;

  const toggleSidebarCollapsed = useCallback(() => {
    const next = !prefs.sidebarCollapsed;
    updatePreferences({ sidebarCollapsed: next });
    void apiFetch("/api/v1/auth/me", {
      method: "PATCH",
      body: JSON.stringify({ preferences: { sidebar_collapsed: next } }),
    }).catch(() => {
      // Local storage preference already persisted; ignore offline/mock error
    });
  }, [prefs.sidebarCollapsed, updatePreferences]);

  const handleToggleTheme = useCallback(() => {
    const next = theme === "light" ? "dark" : "light";
    toggleTheme();
    void apiFetch("/api/v1/auth/me", {
      method: "PATCH",
      body: JSON.stringify({ preferences: { theme: next } }),
    }).catch(() => {
      // Theme attribute + localStorage already updated synchronously
    });
  }, [theme, toggleTheme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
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

  // Accessible mobile drawer focus management & Escape handling
  useEffect(() => {
    if (!mobileNavOpen) return;
    const triggerFallback = mobileTriggerRef.current;
    const prevFocus =
      typeof document !== "undefined"
        ? (document.activeElement as HTMLElement | null)
        : null;
    const drawer = mobileDrawerRef.current;
    drawer?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileNavOpen(false);
        return;
      }
      if (e.key === "Tab" && drawer) {
        const focusables = Array.from(
          drawer.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) return;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      (prevFocus ?? triggerFallback)?.focus?.();
    };
  }, [mobileNavOpen]);

  const visibility = useMemo(
    () => ({ hasPermission, isModuleEnabled }),
    [hasPermission, isModuleEnabled]
  );

  const visibleMainNav = useMemo(
    () =>
      NAVIGATION_REGISTRY.filter(
        (item) => item.group === "main" && isNavItemVisible(item, visibility)
      ),
    [visibility]
  );

  const visibleModuleNav = useMemo(
    () =>
      NAVIGATION_REGISTRY.filter(
        (item) => item.group === "modules" && isNavItemVisible(item, visibility)
      ),
    [visibility]
  );

  const visibleAdditionalNav = useMemo(
    () =>
      NAVIGATION_REGISTRY.filter(
        (item) => item.group === "additional" && isNavItemVisible(item, visibility)
      ),
    [visibility]
  );

  const visibleAdminNav = useMemo(
    () =>
      NAVIGATION_REGISTRY.filter(
        (item) => item.group === "admin" && isNavItemVisible(item, visibility)
      ),
    [visibility]
  );

  const disabledModulesCount = useMemo(
    () =>
      MODULE_CATALOG_META.filter((m) => !isModuleEnabled(m.code)).length,
    [isModuleEnabled]
  );

  const canInspectDesignSystem =
    hasPermission("org.update") ||
    hasPermission("modules.configure") ||
    hasPermission("roles.manage");

  const computedBreadcrumbs = useMemo(
    () => breadcrumbs ?? resolveBreadcrumbs(pathname, title),
    [breadcrumbs, pathname, title]
  );

  const commandItems = useMemo<CommandMenuItem[]>(() => {
    const items: CommandMenuItem[] = [];

    // 1. Permission-aware Quick Actions
    if (isModuleEnabled("tasks") && hasPermission("tasks.write")) {
      items.push({
        id: "action-create-task",
        label: "Create new task",
        group: "Quick Actions",
        subtitle: "Add an operational task directly in Shared Tasks",
        keywords: "new task todo assign",
        icon: <CheckSquare className="h-4 w-4 text-[var(--nbos-accent)]" />,
        onSelect: () => setQuickCreateKind("task"),
      });
    }
    if (isModuleEnabled("crm") && hasPermission("crm.write")) {
      items.push({
        id: "action-add-lead",
        label: "Add CRM lead",
        group: "Quick Actions",
        subtitle: "Capture a commercial prospect in CRM",
        keywords: "new lead prospect crm",
        icon: <Briefcase className="h-4 w-4 text-[var(--nbos-accent)]" />,
        onSelect: () => setQuickCreateKind("lead"),
      });
    }
    if (isModuleEnabled("projects") && hasPermission("projects.write")) {
      items.push({
        id: "action-create-project",
        label: "Create project",
        group: "Quick Actions",
        subtitle: "Launch a new tracked workspace project",
        keywords: "new project milestone",
        icon: <FolderKanban className="h-4 w-4 text-[var(--nbos-accent)]" />,
        onSelect: () => setQuickCreateKind("project"),
      });
    }
    if (isModuleEnabled("finance") && hasPermission("finance.write")) {
      items.push({
        id: "action-record-expense",
        label: "Record finance transaction",
        group: "Quick Actions",
        subtitle: "Post an income or expense ledger record",
        keywords: "expense income finance transaction ledger",
        icon: <FileSpreadsheet className="h-4 w-4 text-[var(--nbos-accent)]" />,
        onSelect: () => setQuickCreateKind("expense"),
      });
    }

    // 2. Active Navigation Destinations
    const activeRoutes = [
      ...visibleMainNav,
      ...visibleModuleNav,
      ...visibleAdditionalNav,
      ...visibleAdminNav,
    ].filter((nav) => nav.status === "active");

    for (const nav of activeRoutes) {
      const Icon = nav.icon;
      items.push({
        id: nav.href,
        label: nav.label,
        group: nav.group === "modules" ? "Modules" : "Navigation",
        subtitle: nav.href,
        keywords: nav.keywords,
        icon: <Icon className="h-4 w-4 text-[var(--nbos-accent)]" />,
        onSelect: () => router.push(nav.href),
      });
    }

    // 3. Secondary Routes
    for (const extra of EXTRA_COMMAND_ROUTES) {
      if (!extra.isAllowed(visibility)) continue;
      const Icon = extra.icon;
      items.push({
        id: extra.href,
        label: extra.label,
        group: extra.group,
        subtitle: extra.href,
        keywords: extra.keywords,
        icon: <Icon className="h-4 w-4 text-[var(--nbos-accent)]" />,
        onSelect: () => router.push(extra.href),
      });
    }

    // 4. Workspace Utility Commands
    items.push({
      id: "util-toggle-theme",
      label: `Switch to ${theme === "light" ? "Dark" : "Light"} theme`,
      group: "Preferences",
      subtitle: "Updates application color mode",
      keywords: "theme dark light appearance",
      icon:
        theme === "light" ? (
          <Moon className="h-4 w-4 text-[var(--nbos-accent)]" />
        ) : (
          <Sun className="h-4 w-4 text-[var(--nbos-accent)]" />
        ),
      onSelect: handleToggleTheme,
    });

    items.push({
      id: "util-toggle-sidebar",
      label: sidebarCollapsed ? "Expand navigation sidebar" : "Collapse navigation sidebar",
      group: "Preferences",
      subtitle: "Persists sidebar layout preference",
      keywords: "sidebar collapse expand navigation",
      icon: sidebarCollapsed ? (
        <PanelLeftOpen className="h-4 w-4 text-[var(--nbos-accent)]" />
      ) : (
        <PanelLeftClose className="h-4 w-4 text-[var(--nbos-accent)]" />
      ),
      onSelect: toggleSidebarCollapsed,
    });

    if (hasPermission("notifications.read")) {
      items.push({
        id: "util-notifications",
        label: "Open notifications inbox",
        group: "Navigation",
        subtitle: "/app/notifications",
        keywords: "notifications alerts unread",
        icon: <Bell className="h-4 w-4 text-[var(--nbos-accent)]" />,
        onSelect: () => router.push("/app/notifications"),
      });
    }

    return items;
  }, [
    isModuleEnabled,
    hasPermission,
    visibleMainNav,
    visibleModuleNav,
    visibleAdditionalNav,
    visibleAdminNav,
    visibility,
    theme,
    sidebarCollapsed,
    handleToggleTheme,
    toggleSidebarCollapsed,
    router,
  ]);

  if (loading || !user || !activeMembership) {
    return (
      <div className="min-h-screen bg-[var(--nbos-bg-canvas)] p-8">
        <LoadingState label="Verifying workspace session..." />
      </div>
    );
  }

  const handleSidebarKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const target = e.target as HTMLElement;
    if (!target.matches('[data-nav-item="true"]')) return;
    const navLinks = Array.from(
      e.currentTarget.querySelectorAll<HTMLElement>('[data-nav-item="true"]')
    );
    const idx = navLinks.indexOf(target);
    if (idx === -1 || navLinks.length === 0) return;
    e.preventDefault();
    const nextIdx =
      e.key === "ArrowDown"
        ? (idx + 1) % navLinks.length
        : (idx - 1 + navLinks.length) % navLinks.length;
    navLinks[nextIdx]?.focus();
  };

  const renderNavItem = (item: NavRegistryItem, collapsed: boolean) => {
    const Icon = item.icon;
    return (
      <ModuleNavItem
        key={item.id}
        href={item.href}
        label={item.label}
        icon={<Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
        active={item.status === "active" && isNavRouteActive(item, pathname)}
        collapsed={collapsed}
        status={item.status}
        statusNote={item.statusNote}
        onClick={() => setMobileNavOpen(false)}
      />
    );
  };

  const renderSidebarContent = (collapsed: boolean, isMobile = false) => (
    <div className="flex h-full flex-col justify-between bg-[var(--nbos-shell-bg)] text-[var(--nbos-shell-ink)]">
      <div className="space-y-3 p-3">
        {/* Brand Badge + Collapse */}
        <div
          className={`flex items-center gap-2 px-1 pt-1 ${
            collapsed ? "flex-col justify-center" : "justify-between"
          }`}
        >
          <Link
            href="/app"
            onClick={() => setMobileNavOpen(false)}
            className="nbos-focusable flex items-center gap-2.5 rounded-[var(--nbos-radius-sm)]"
          >
            <BrandBadge size={34} inverted />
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
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <Tooltip
              content={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              side="right"
            >
              <button
                type="button"
                onClick={toggleSidebarCollapsed}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-pressed={collapsed}
                className="nbos-focusable hidden rounded p-1.5 text-[var(--nbos-shell-muted)] hover:bg-[var(--nbos-shell-elevated)] hover:text-[var(--nbos-shell-ink)] lg:inline-flex cursor-pointer"
              >
                {collapsed ? (
                  <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </Tooltip>
          )}
        </div>

        {/* Workspace Switcher (stays interactive in collapsed mode too) */}
        <OrganizationSwitcher
          id={isMobile ? "org-switcher-mobile" : "org-switcher"}
          organizations={memberships}
          activeOrganizationId={activeMembership.organization_id}
          onSelect={(id) => switchOrganization(id)}
          onNavigate={() => setMobileNavOpen(false)}
          collapsed={collapsed}
          switching={switchingOrg}
        />

        {/* Primary Workspace Navigation */}
        <nav
          aria-label="Workspace navigation"
          onKeyDown={handleSidebarKeyDown}
          className="space-y-3"
        >
          {/* Main */}
          <div className="space-y-0.5">
            {visibleMainNav.map((item) => renderNavItem(item, collapsed))}
          </div>

          {/* Enabled Modules */}
          <div className="space-y-0.5 border-t border-[var(--nbos-shell-border)] pt-3">
            {!collapsed && (
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--nbos-shell-muted)]">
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
              visibleModuleNav.map((item) => renderNavItem(item, collapsed))
            )}
            {!collapsed &&
              disabledModulesCount > 0 &&
              hasPermission("modules.read") && (
                <Link
                  href="/app/modules"
                  onClick={() => setMobileNavOpen(false)}
                  className="nbos-focusable mt-1 flex items-center justify-between rounded-[var(--nbos-radius-sm)] px-3 py-1.5 text-[11px] font-medium text-[var(--nbos-shell-muted)] hover:bg-[var(--nbos-shell-hover)] hover:text-[var(--nbos-shell-ink)]"
                >
                  <span className="flex items-center gap-2">
                    <Blocks className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                    <span>Inactive modules</span>
                  </span>
                  <span className="nbos-mono rounded bg-[var(--nbos-shell-elevated)] px-1.5 py-0.5 text-[10px]">
                    {disabledModulesCount}
                  </span>
                </Link>
              )}
          </div>

          {/* Additional Intelligence & Reports */}
          {visibleAdditionalNav.length > 0 && (
            <div className="space-y-0.5 border-t border-[var(--nbos-shell-border)] pt-3">
              {!collapsed && (
                <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--nbos-shell-muted)]">
                  Intelligence
                </p>
              )}
              {visibleAdditionalNav.map((item) => renderNavItem(item, collapsed))}
            </div>
          )}

          {/* Administration */}
          {visibleAdminNav.length > 0 && (
            <div className="space-y-0.5 border-t border-[var(--nbos-shell-border)] pt-3">
              {!collapsed && (
                <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--nbos-shell-muted)]">
                  Administration
                </p>
              )}
              {visibleAdminNav.map((item) => renderNavItem(item, collapsed))}
            </div>
          )}
        </nav>
      </div>

      {/* Sidebar Footer */}
      <div className="border-t border-[var(--nbos-shell-border)] p-3.5">
        {!collapsed && (
          <div className="mb-3 flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[var(--nbos-shell-ink)]">
                {user.full_name}
              </p>
              <p className="truncate text-[11px] text-[var(--nbos-shell-muted)]">
                {activeMembership.role_name}
              </p>
            </div>
            <Link
              href="/app/settings?tab=personal"
              aria-label="Personal preferences"
              onClick={() => setMobileNavOpen(false)}
              className="nbos-focusable rounded p-1.5 text-[var(--nbos-shell-muted)] hover:bg-[var(--nbos-shell-elevated)] hover:text-[var(--nbos-shell-ink)]"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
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
          <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {!collapsed && <span>Sign out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--nbos-shell-bg)] text-[var(--nbos-ink-primary)]">
      {/* Desktop Dark Obsidian Sidebar */}
      <aside
        aria-label="Application sidebar"
        className={`hidden shrink-0 transition-[width] duration-[var(--nbos-duration-standard)] lg:block ${
          sidebarCollapsed
            ? "w-[var(--nbos-sidebar-collapsed)]"
            : "w-[var(--nbos-sidebar-width)]"
        }`}
      >
        <div className="sticky top-0 h-screen overflow-y-auto overflow-x-visible">
          {renderSidebarContent(sidebarCollapsed, false)}
        </div>
      </aside>

      {/* Accessible Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-[var(--nbos-z-drawer)] flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation menu"
        >
          <div
            ref={mobileDrawerRef}
            className="nbos-animate-drawer w-72 max-w-[85vw] overflow-y-auto border-r border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-bg)]"
          >
            {renderSidebarContent(false, true)}
          </div>
          <div
            aria-hidden="true"
            className="flex-1 bg-black/55 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      {/* Primary Workspace Canvas Framed Inside the OS Shell */}
      <div className="flex min-w-0 flex-1 flex-col bg-[var(--nbos-bg-canvas)] lg:my-2.5 lg:mr-2.5 lg:overflow-hidden lg:rounded-[var(--nbos-radius-xl)] lg:border lg:border-[var(--nbos-border-subtle)] lg:shadow-[var(--nbos-shadow-frame)]">
        {/* Topbar */}
        <header className="sticky top-0 z-[var(--nbos-z-header)] flex h-[var(--nbos-header-height)] items-center justify-between gap-2 border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]/95 px-3 backdrop-blur-sm sm:gap-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              ref={mobileTriggerRef}
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              aria-expanded={mobileNavOpen}
              className="nbos-focusable rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-2 text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] lg:hidden cursor-pointer"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <Breadcrumbs items={computedBreadcrumbs} compactMobile />
            </div>
          </div>

          {/* Right Header Controls */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <GlobalSearchBox
              key={activeMembership.organization_id}
              organizationId={activeMembership.organization_id}
            />

            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label="Open command palette"
              className="nbos-focusable inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] px-2.5 text-xs font-medium text-[var(--nbos-ink-secondary)] transition-colors hover:border-[var(--nbos-border-strong)] hover:text-[var(--nbos-ink-primary)] sm:px-3 cursor-pointer"
            >
              <Command className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">Commands</span>
              <kbd className="nbos-mono hidden rounded bg-[var(--nbos-surface-1)] px-1.5 py-0.5 text-[10px] text-[var(--nbos-ink-muted)] sm:inline">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Toggle color theme"
              className="nbos-focusable inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-secondary)] transition-colors hover:bg-[var(--nbos-hover-bg)] cursor-pointer"
            >
              {theme === "light" ? (
                <Moon className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Sun className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <NotificationPopover
              organizationId={activeMembership.organization_id}
              canRead={hasPermission("notifications.read")}
            />

            <HelpPopover
              activeMembership={activeMembership}
              hasPermission={hasPermission}
            />

            <ProfileMenu
              user={user}
              activeMembership={activeMembership}
              hasPermission={hasPermission}
              canInspectDesignSystem={canInspectDesignSystem}
              sidebarCollapsed={sidebarCollapsed}
              onToggleSidebar={toggleSidebarCollapsed}
              onLogout={logout}
            />
          </div>
        </header>

        {/* Main Workspace Page Content */}
        <main
          className={`flex-1 ${
            prefs.density === "compact" ? "py-4 lg:py-5" : "py-6 lg:py-8"
          }`}
        >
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

      {/* Command Palette */}
      <CommandMenu
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        items={commandItems}
      />

      {/* Quick Create Modal triggered from Command Palette */}
      <QuickCreateModal
        kind={quickCreateKind}
        organizationId={activeMembership.organization_id}
        defaultAssigneeUserId={user.id}
        onClose={() => setQuickCreateKind(null)}
      />
    </div>
  );
}
