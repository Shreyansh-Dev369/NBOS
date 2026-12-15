"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth-context";

interface TabItem {
  label: string;
  href: string;
  exact?: boolean;
  permission?: string;
}

const AI_TABS: TabItem[] = [
  { label: "Business Assistant", href: "/app/ai", exact: true, permission: "ai.use" },
  { label: "Knowledge Base", href: "/app/ai/knowledge", permission: "ai.use" },
  { label: "Action Approvals", href: "/app/ai/actions", permission: "ai.use" },
  { label: "Usage & Quotas", href: "/app/ai/usage", permission: "ai.usage.read" },
  {
    label: "Provider Status",
    href: "/app/integrations",
    permission: "integrations.read",
  },
];

export function AISubNav() {
  const pathname = usePathname();
  const { hasPermission } = useAuth();

  return (
    <nav
      aria-label="AI Intelligence Navigation"
      className="mb-6 flex flex-wrap gap-1.5 border-b border-[var(--nbos-border-subtle)] pb-3"
    >
      {AI_TABS.filter((t) => !t.permission || hasPermission(t.permission)).map(
        (tab) => {
          const active = tab.exact
            ? pathname === tab.href
            : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`nbos-focusable rounded-[var(--nbos-radius-sm)] border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "border-[var(--nbos-accent)] bg-[var(--nbos-accent)] text-[var(--nbos-accent-contrast)]"
                  : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-surface-2)]"
              }`}
            >
              {tab.label}
            </Link>
          );
        }
      )}
    </nav>
  );
}
