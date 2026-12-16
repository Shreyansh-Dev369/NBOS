import type { Metadata } from "next";
import { AiAndIntegrationsSection } from "@/components/marketing/ai-and-integrations-section";
import { ConnectedSystemSection } from "@/components/marketing/connected-system-section";
import { HeroSection } from "@/components/marketing/hero-section";
import { MarketingPageShell } from "@/components/marketing/marketing-shell";
import { ModuleShowcaseSection } from "@/components/marketing/module-showcase-section";
import { OnboardingJourneySection } from "@/components/marketing/onboarding-journey-section";
import { PricingFaqCtaSection } from "@/components/marketing/pricing-and-footer";
import { ProductIntroSection } from "@/components/marketing/product-intro-section";
import { buildPageMetadata, getSoftwareStructuredData } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "NBOS — Everything in your business. Finally connected.",
  description:
    "Narayana Business Operating Systems unifies CRM, ERP Core, Finance, Project Management, Task Management, and permission-scoped AI in one configurable multi-tenant operating system.",
  path: "/",
});

export default function HomePage() {
  const structuredData = getSoftwareStructuredData();

  return (
    <MarketingPageShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <HeroSection />
      <ProductIntroSection />
      <ConnectedSystemSection />
      <ModuleShowcaseSection />
      <OnboardingJourneySection />
      <AiAndIntegrationsSection />
      <PricingFaqCtaSection />
    </MarketingPageShell>
  );
}
