"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, Menu, X } from "lucide-react";
import { NbosWordmark } from "@/components/brand";
import {
  MODULES_MENU,
  PLATFORM_MENU,
  RESOURCES_MENU,
  SOLUTIONS_MENU,
  type NavDropdownItem,
} from "@/data/marketing/site-config";

type MenuKey = "platform" | "modules" | "solutions" | "resources";

interface NavDropdownConfig {
  key: MenuKey;
  label: string;
  basePath: string;
  items: readonly NavDropdownItem[];
  footerLink?: { label: string; href: string };
}

const DROPDOWN_CONFIGS: readonly NavDropdownConfig[] = [
  {
    key: "platform",
    label: "Platform",
    basePath: "/platform",
    items: PLATFORM_MENU,
  },
  {
    key: "modules",
    label: "Modules",
    basePath: "/modules",
    items: MODULES_MENU,
    footerLink: { label: "Browse full modules directory", href: "/modules" },
  },
  {
    key: "solutions",
    label: "Solutions",
    basePath: "/solutions",
    items: SOLUTIONS_MENU,
  },
  {
    key: "resources",
    label: "Resources",
    basePath: "/resources",
    items: RESOURCES_MENU,
  },
];

export function MarketingHeader() {
  const pathname = usePathname() || "/";
  const [menuState, setMenuState] = useState<{ key: MenuKey; path: string } | null>(null);
  const [mobileState, setMobileState] = useState<{ open: boolean; path: string }>({
    open: false,
    path: pathname,
  });
  const navRef = useRef<HTMLDivElement>(null);

  const openMenu = menuState && menuState.path === pathname ? menuState.key : null;
  const mobileOpen = mobileState.open && mobileState.path === pathname;

  const setOpenMenu = (value: MenuKey | null | ((curr: MenuKey | null) => MenuKey | null)) => {
    setMenuState((prev) => {
      const current = prev && prev.path === pathname ? prev.key : null;
      const next = typeof value === "function" ? value(current) : value;
      return next ? { key: next, path: pathname } : null;
    });
  };

  const setMobileOpen = (value: boolean | ((curr: boolean) => boolean)) => {
    setMobileState((prev) => {
      const current = prev.open && prev.path === pathname;
      const next = typeof value === "function" ? value(current) : value;
      return { open: next, path: pathname };
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuState(null);
        setMobileState((prev) => ({ ...prev, open: false }));
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setMenuState(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, []);

  const isRouteActive = (basePath: string) =>
    basePath === "/" ? pathname === "/" : pathname === basePath || pathname.startsWith(`${basePath}/`);

  const activeConfig = DROPDOWN_CONFIGS.find((cfg) => cfg.key === openMenu);

  return (
    <header
      ref={navRef}
      className="sticky top-0 z-[var(--nbos-z-header)] border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/92 backdrop-blur-md"
    >
      <div className="mx-auto flex h-[var(--nbos-header-height)] max-w-[var(--nbos-container-marketing)] items-center justify-between gap-4 px-5 sm:px-8">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center rounded-[var(--nbos-radius-sm)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nbos-accent)] focus-visible:ring-offset-2"
          aria-label="NBOS — Narayana Business Operating Systems Home"
        >
          <NbosWordmark size={26} />
        </Link>

        {/* Desktop primary navigation */}
        <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Primary navigation">
          {DROPDOWN_CONFIGS.map((cfg) => {
            const isOpen = openMenu === cfg.key;
            const isActive = isRouteActive(cfg.basePath);
            return (
              <div key={cfg.key} className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((curr) => (curr === cfg.key ? null : cfg.key))}
                  aria-expanded={isOpen}
                  aria-controls={`nav-menu-${cfg.key}`}
                  className={`inline-flex items-center gap-1 rounded-[var(--nbos-radius-sm)] px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                    isOpen || isActive
                      ? "bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-primary)]"
                      : "text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)]"
                  }`}
                >
                  <span>{cfg.label}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-150 ${
                      isOpen ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {isOpen && activeConfig && (
                  <div
                    id={`nav-menu-${cfg.key}`}
                    role="region"
                    aria-label={`${cfg.label} menu`}
                    className={`absolute left-0 top-full z-[var(--nbos-z-dropdown)] mt-2 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-2 shadow-[var(--nbos-shadow-popover)] ${
                      cfg.key === "modules" ? "w-[440px]" : "w-[320px]"
                    }`}
                  >
                    <div className={cfg.key === "modules" ? "grid grid-cols-2 gap-1" : "space-y-0.5"}>
                      {cfg.items.map((item) => {
                        const itemActive = pathname === item.href;
                        return (
                          <Link
                            key={item.href + item.title}
                            href={item.href}
                            onClick={() => setOpenMenu(null)}
                            className={`block rounded-[var(--nbos-radius-sm)] px-3 py-2.5 transition-colors ${
                              itemActive
                                ? "bg-[var(--nbos-selected-bg)]"
                                : "hover:bg-[var(--nbos-surface-2)]"
                            }`}
                          >
                            <p className="text-[12.5px] font-bold text-[var(--nbos-ink-primary)]">
                              {item.title}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-[var(--nbos-ink-muted)]">
                              {item.description}
                            </p>
                          </Link>
                        );
                      })}
                    </div>
                    {cfg.footerLink && (
                      <div className="mt-2 border-t border-[var(--nbos-divider)] px-2 pt-2">
                        <Link
                          href={cfg.footerLink.href}
                          onClick={() => setOpenMenu(null)}
                          className="inline-flex w-full items-center justify-between rounded-[var(--nbos-radius-sm)] px-2 py-1.5 text-[12px] font-bold text-[var(--nbos-accent)] hover:bg-[var(--nbos-accent-tint)]"
                        >
                          <span>{cfg.footerLink.label}</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          <Link
            href="/pricing"
            className={`rounded-[var(--nbos-radius-sm)] px-3 py-1.5 text-[13px] font-semibold transition-colors ${
              isRouteActive("/pricing")
                ? "bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-primary)]"
                : "text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)]"
            }`}
          >
            Pricing
          </Link>
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-2.5">
          <Link
            href="/login"
            className="hidden rounded-[var(--nbos-radius-sm)] px-3 py-1.5 text-[13px] font-semibold text-[var(--nbos-ink-primary)] transition-colors hover:bg-[var(--nbos-surface-2)] sm:inline-flex"
          >
            Sign in
          </Link>
          <Link
            href="/register"
            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-ink-primary)] px-4 text-[13px] font-semibold text-[var(--nbos-surface-1)] transition-colors hover:bg-[var(--nbos-accent)] hover:text-[var(--nbos-accent-contrast)]"
          >
            <span>Get started</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((curr) => !curr)}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen}
            aria-controls="mobile-marketing-drawer"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-primary)] hover:border-[var(--nbos-border-strong)] lg:hidden"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div
          id="mobile-marketing-drawer"
          className="max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-5 py-5 lg:hidden"
        >
          <nav className="space-y-5" aria-label="Mobile navigation">
            {DROPDOWN_CONFIGS.map((group) => (
              <div key={group.key}>
                <Link
                  href={group.basePath}
                  onClick={() => setMobileOpen(false)}
                  className="nbos-label block pb-2 text-[var(--nbos-ink-muted)] hover:text-[var(--nbos-ink-primary)]"
                >
                  {group.label}
                </Link>
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {group.items.map((item) => (
                    <Link
                      key={item.href + item.title}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`rounded-[var(--nbos-radius-sm)] px-2.5 py-2 text-[13px] font-semibold transition-colors ${
                        pathname === item.href
                          ? "bg-[var(--nbos-selected-bg)] text-[var(--nbos-accent)]"
                          : "text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-surface-2)]"
                      }`}
                    >
                      {item.title}
                    </Link>
                  ))}
                </div>
              </div>
            ))}

            <div className="border-t border-[var(--nbos-divider)] pt-4">
              <div className="grid grid-cols-2 gap-2.5">
                <Link
                  href="/pricing"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex h-10 items-center justify-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] text-[13px] font-semibold text-[var(--nbos-ink-primary)]"
                >
                  Pricing
                </Link>
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex h-10 items-center justify-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] text-[13px] font-semibold text-[var(--nbos-ink-primary)]"
                >
                  Sign in
                </Link>
              </div>
              <Link
                href="/register"
                onClick={() => setMobileOpen(false)}
                className="mt-2.5 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-ink-primary)] text-[13px] font-semibold text-[var(--nbos-surface-1)]"
              >
                <span>Get started with NBOS</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
