import type { Metadata } from "next";
import type { ReactNode } from "react";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Workspace Initialization",
  description: "Configure your organization settings and select initial NBOS modules.",
  path: "/onboarding",
});

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return children;
}
