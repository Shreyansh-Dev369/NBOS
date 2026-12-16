import type { Metadata } from "next";

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ||
  "http://localhost:3000";

export const SITE_NAME = "NBOS — Narayana Business Operating Systems";
export const SITE_TAGLINE = "Your business. Your modules. Your operating system.";

export function buildPageMetadata({
  title,
  description,
  path = "/",
}: {
  title: string;
  description: string;
  path?: string;
}): Metadata {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const canonicalUrl = `${SITE_URL}${normalizedPath}`;
  const fullTitle = title.includes("NBOS") ? title : `${title} — NBOS`;

  return {
    title: fullTitle,
    description,
    metadataBase: new URL(SITE_URL),
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: fullTitle,
      description,
      url: canonicalUrl,
      locale: "en_US",
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
    },
  };
}

export function getSoftwareStructuredData() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "NBOS — Narayana Business Operating Systems",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    description:
      "Modular multi-tenant business operating system unifying CRM, ERP Core, Finance, Project Management, Task Management, and permission-scoped AI.",
    url: SITE_URL,
  };
}
