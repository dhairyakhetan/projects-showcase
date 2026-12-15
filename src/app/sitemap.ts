import type { MetadataRoute } from "next";
import { panels, SITE_URL } from "@/lib/content";

/** The six pages, the simulator he features, and the games the Play page links. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...panels.map(panel => ({
      url: `${SITE_URL}/${panel.id}`,
      changeFrequency: "monthly" as const,
      priority: panel.id === "home" ? 1 : 0.8,
    })),
    ...["archer-mrsi", "blackjack", "poker", "blockgame"].map(path => ({
      url: `${SITE_URL}/${path}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
