"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { ArrowUpRight, ChevronDown, Menu, X } from "lucide-react";
import { NbosWordmark } from "@/components/ui/nbos-mark";

interface NavDropdownItem {
  title: string;
  description: string;
  href: string;
}

const PRODUCT_MENU: NavDropdownItem[] = [
  {
    title: "Connected Architecture",
    description: "How CRM, ERP, Finance, Projects, Tasks, and AI share one ledger.",
    href: "#product",
  },
  {
    title: "How NBOS Works",
    description: "Five steps from workspace creation to unified operations.",
    href: "#how-it-works",
  },
  {
    title: "Governed AI Layer",
    description: "Permission-scoped RAG, streaming answers, and human approvals.",
    href: "#ai",
  },
];

const SOLUTIONS_MENU: NavDropdownItem[] = [
  {
    title: "Revenue & Client Operations",
    description: "Leads, pipeline deals, and conversion into ERP customers.",
    href: "#modules",
  },
  {
    title: "Finance & Billing Control",
    description: "Multi-line invoicing, partial payments, and cashflow tracking.",
    href: "#modules",
  },
  {
    title: "Delivery & Team Execution",
    description: "Projects, milestones, and shared operational tasks.",
    href: "#modules",
  },
];

const RESOURCES_MENU: NavDropdownItem[] = [
  {
    title: "AI Capabilities & Roadmap",
    description: "Clear separation between shipped intelligence and upcoming phases.",
    href: "#ai",
  },
  {
    title: "Integrations Directory",
    description: "Active LLM adapters alongside planned external connectors.",
    href: "#integrations",
  },
  {
    title: "Sign in to Workspace",
    description: "Access an existing organization with session authentication.",
    href: "/login",
  },
];

export function MarketingHeader() {
  const [openMenu, setOpenMenu] = useState<"product" | "solutions" | "resources" | null>(
    null
  );
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenu(null);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const renderDropdown = (items: NavDropdownItem[]) => (
    <div className="absolute left-0 top-full z-40 mt-2 w-80 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-2 shadow-[var(--nbos-shadow-frame)]">
      {items.map((item) => (
        <Link
          key={item.title}
          href={item.href}
          onClick={() => setOpenMenu(null)}
          className="block rounded-[var(--nbos-radius-sm)] px-3 py-2.5 transition-colors hover:bg-[var(--nbos-surface-2)]"
        >
          <p className="text-xs font-bold text-[var(--nbos-ink-primary)]">
            {item.title}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-[var(--nbos-ink-muted)]">
            {item.description}
          </p>
        </Link>
      ))}
    </div>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="nbos-focusable rounded-[var(--nbos-radius-sm)]">
          <NbosWordmark size={26} />
        </Link>

        {/* Center Desktop Navigation */}
        <nav
          aria-label="Primary marketing navigation"
          className="hidden items-center gap-1 lg:flex"
          onMouseLeave={() => setOpenMenu(null)}
        >
          <div className="relative">
            <button
              type="button"
              aria-expanded={openMenu === "product"}
              onClick={() =>
                setOpenMenu((prev) => (prev === "product" ? null : "product"))
              }
              className="nbos-focusable inline-flex items-center gap-1 rounded-[var(--nbos-radius-sm)] px-3 py-2 text-sm font-medium text-[var(--nbos-ink-secondary)] transition-colors hover:text-[var(--nbos-ink-primary)] cursor-pointer"
            >
              Product
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {openMenu === "product" && renderDropdown(PRODUCT_MENU)}
          </div>

          <div className="relative">
            <button
              type="button"
              aria-expanded={openMenu === "solutions"}
              onClick={() =>
                setOpenMenu((prev) => (prev === "solutions" ? null : "solutions"))
              }
              className="nbos-focusable inline-flex items-center gap-1 rounded-[var(--nbos-radius-sm)] px-3 py-2 text-sm font-medium text-[var(--nbos-ink-secondary)] transition-colors hover:text-[var(--nbos-ink-primary)] cursor-pointer"
            >
              Solutions
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {openMenu === "solutions" && renderDropdown(SOLUTIONS_MENU)}
          </div>

          <Link
            href="#modules"
            className="nbos-focusable rounded-[var(--nbos-radius-sm)] px-3 py-2 text-sm font-medium text-[var(--nbos-ink-secondary)] transition-colors hover:text-[var(--nbos-ink-primary)]"
          >
            Modules
          </Link>

          <div className="relative">
            <button
              type="button"
              aria-expanded={openMenu === "resources"}
              onClick={() =>
                setOpenMenu((prev) => (prev === "resources" ? null : "resources"))
              }
              className="nbos-focusable inline-flex items-center gap-1 rounded-[var(--nbos-radius-sm)] px-3 py-2 text-sm font-medium text-[var(--nbos-ink-secondary)] transition-colors hover:text-[var(--nbos-ink-primary)] cursor-pointer"
            >
              Resources
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {openMenu === "resources" && renderDropdown(RESOURCES_MENU)}
          </div>

          <Link
            href="#pricing"
            className="nbos-focusable rounded-[var(--nbos-radius-sm)] px-3 py-2 text-sm font-medium text-[var(--nbos-ink-secondary)] transition-colors hover:text-[var(--nbos-ink-primary)]"
          >
            Pricing
          </Link>
        </nav>

        {/* Right Utility Actions */}
        <div className="hidden items-center gap-3 lg:flex">
          <Link
            href="/login"
            className="nbos-focusable rounded-[var(--nbos-radius-sm)] px-3.5 py-2 text-sm font-semibold text-[var(--nbos-ink-secondary)] transition-colors hover:bg-[var(--nbos-surface-2)] hover:text-[var(--nbos-ink-primary)]"
          >
            Sign in
          </Link>
          <Link
            href="/register"
            className="nbos-focusable inline-flex items-center gap-1.5 rounded-full bg-[var(--nbos-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--nbos-accent-contrast)] transition-colors hover:bg-[var(--nbos-accent-hover)]"
          >
            Get started
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>

        {/* Mobile Menu Trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((o) => !o)}
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          className="nbos-focusable inline-flex h-10 w-10 items-center justify-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] text-[var(--nbos-ink-primary)] lg:hidden cursor-pointer"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-4 py-5 lg:hidden">
          <nav aria-label="Mobile navigation" className="space-y-1">
            {[
              { label: "Product", href: "#product" },
              { label: "Solutions", href: "#how-it-works" },
              { label: "Modules", href: "#modules" },
              { label: "AI & Integrations", href: "#ai" },
              { label: "Pricing", href: "#pricing" },
            ].map((item) => (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="block rounded-[var(--nbos-radius-sm)] px-3 py-2.5 text-sm font-semibold text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-surface-2)]"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[var(--nbos-border-subtle)] pt-4">
            <Link
              href="/login"
              onClick={() => setMobileOpen(false)}
              className="inline-flex h-10 items-center justify-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] text-sm font-semibold text-[var(--nbos-ink-primary)]"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              onClick={() => setMobileOpen(false)}
              className="inline-flex h-10 items-center justify-center rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-accent)] text-sm font-semibold text-[var(--nbos-accent-contrast)]"
            >
              Get started
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
