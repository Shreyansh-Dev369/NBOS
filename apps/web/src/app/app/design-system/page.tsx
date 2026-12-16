"use client";

import { Moon, Palette, Sun } from "lucide-react";
import { BrandAndTokensSection } from "@/components/design-system/tokens-section";
import { ComponentsGallerySection } from "@/components/design-system/components-gallery-section";
import { ProductAndOverlaysSection } from "@/components/design-system/product-overlays-section";
import { AppShell } from "@/components/shell/app-shell";
import { Badge, Button, ErrorState, SectionTabs } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { useState } from "react";

type InspectorTab = "all" | "tokens" | "components" | "product";

export default function DesignSystemShowcasePage() {
  const { hasPermission } = useAuth();
  const { theme, setTheme } = useTheme();
  const [sectionTab, setSectionTab] = useState<InspectorTab>("all");

  const isAuthorized =
    hasPermission("org.update") ||
    hasPermission("modules.configure") ||
    hasPermission("roles.manage");

  return (
    <AppShell
      title="NBOS Design System Inspector"
      subtitle="Authorized internal verification suite displaying live brand assets, semantic tokens, light/dark themes, and production UI primitives."
      actions={
        isAuthorized ? (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info">Internal · Authorized</Badge>
            <Button
              size="sm"
              variant={theme === "light" ? "primary" : "secondary"}
              onClick={() => setTheme("light")}
            >
              <Sun className="h-3.5 w-3.5" /> Light Theme
            </Button>
            <Button
              size="sm"
              variant={theme === "dark" ? "primary" : "secondary"}
              onClick={() => setTheme("dark")}
            >
              <Moon className="h-3.5 w-3.5" /> Dark Theme
            </Button>
          </div>
        ) : null
      }
    >
      {!isAuthorized ? (
        <ErrorState
          title="Restricted Workspace Tool"
          message="Access to the NBOS Design System Inspector requires organization administration privileges (org.update, modules.configure, or roles.manage)."
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--nbos-ink-secondary)]">
              <Palette className="h-4 w-4 text-[var(--nbos-accent)]" />
              <span>Filter Showcase Sections</span>
            </div>
            <SectionTabs
              ariaLabel="Design system sections"
              value={sectionTab}
              onChange={setSectionTab}
              tabs={[
                { code: "all", label: "All Sections" },
                { code: "tokens", label: "Brand & Tokens" },
                { code: "components", label: "Foundations & Forms" },
                { code: "product", label: "Data, Overlays & Product" },
              ]}
            />
          </div>

          {(sectionTab === "all" || sectionTab === "tokens") && (
            <BrandAndTokensSection activeTheme={theme} />
          )}

          {(sectionTab === "all" || sectionTab === "components") && (
            <ComponentsGallerySection />
          )}

          {(sectionTab === "all" || sectionTab === "product") && (
            <ProductAndOverlaysSection />
          )}
        </div>
      )}
    </AppShell>
  );
}
