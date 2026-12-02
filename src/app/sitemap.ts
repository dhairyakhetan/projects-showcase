import type { MetadataRoute } from "next";
import { panels, SITE_URL } from "@/lib/content";

/** The five pages, plus the simulator he features. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...panels.map(panel => ({
      url: `${SITE_URL}/${panel.id}`,
      changeFrequency: "monthly" as const,
      priority: panel.id === "home" ? 1 : 0.8,
    })),
    { url: `${SITE_URL}/archer-mrsi`, changeFrequency: "monthly" as const, priority: 0.6 },
  ];
}
