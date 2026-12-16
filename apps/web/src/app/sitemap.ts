import type { MetadataRoute } from "next";
import { NBOS_MODULES } from "@/data/marketing/modules-catalog";
import { SITE_URL } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const staticRoutes = [
    "",
    "/platform",
    "/modules",
    "/solutions",
    "/pricing",
    "/resources",
    "/about",
    "/contact",
    "/login",
    "/register",
  ];

  const moduleRoutes = NBOS_MODULES.map((m) => `/modules/${m.slug}`);

  return [...staticRoutes, ...moduleRoutes].map((route) => ({
    url: `${SITE_URL}${route}`,
    changeFrequency: route === "" ? "weekly" : "monthly",
    priority: route === "" ? 1.0 : route.startsWith("/modules") ? 0.85 : 0.8,
  }));
}
