import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/api/public/site/"],
        disallow: [
          "/api/",
          "/dashboard", "/onboarding", "/accounts", "/compose", "/setup", "/inbox", "/mail", "/channels",
          "/calendar", "/queue", "/planning", "/media", "/bio", "/history", "/analytics", "/brand", "/settings", "/admin", "/studio", "/grow",
          "/sign-in", "/sign-up", "/invite/",
        ],
      },
    ],
    sitemap: `${siteUrl()}/sitemap.xml`,
    host: siteUrl(),
  };
}
