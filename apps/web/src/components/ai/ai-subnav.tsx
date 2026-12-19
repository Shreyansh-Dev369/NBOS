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
  { label: "Agents & Tools", href: "/app/ai/agents", permission: "ai.use" },
  { label: "Action Approvals", href: "/app/ai/actions", permission: "ai.use" },
  {
    label: "Workflows",
    href: "/app/ai/workflows",
    permission: "ai.workflows.read",
  },
  { label: "Usage & Quotas", href: "/app/ai/usage", permission: "ai.usage.read" },
  {
    label: "Integrations & MCP",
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
      className="mb-6 inline-flex flex-wrap gap-1 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-1"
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
              className={`nbos-focusable rounded-[var(--nbos-radius-sm)] px-3 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? "bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-primary)] shadow-[0_1px_2px_rgba(17,19,24,0.06)]"
                  : "text-[var(--nbos-ink-secondary)] hover:text-[var(--nbos-ink-primary)]"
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
