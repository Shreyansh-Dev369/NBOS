import { AiAndIntegrationsSection } from "@/components/marketing/ai-and-integrations-section";
import { ConnectedSystemSection } from "@/components/marketing/connected-system-section";
import { HeroSection } from "@/components/marketing/hero-section";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { ModuleShowcaseSection } from "@/components/marketing/module-showcase-section";
import { OnboardingJourneySection } from "@/components/marketing/onboarding-journey-section";
import { PricingAndFooterSection } from "@/components/marketing/pricing-and-footer";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[var(--nbos-bg-canvas)] text-[var(--nbos-ink-primary)]">
      <MarketingHeader />
      <main>
        <HeroSection />
        <ConnectedSystemSection />
        <ModuleShowcaseSection />
        <OnboardingJourneySection />
        <AiAndIntegrationsSection />
        <PricingAndFooterSection />
      </main>
    </div>
  );
}
