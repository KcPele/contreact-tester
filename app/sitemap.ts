import type { MetadataRoute } from "next";
import { PUBLIC_ROUTES, siteUrl } from "@/lib/seo/site";
import { DOC_DETAILS } from "@/modules/docs/detail-content";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const lastModified = new Date();
  const url = (path: string) => new URL(path, base).toString();

  return [
    ...PUBLIC_ROUTES.map((route) => ({
      url: url(route.path),
      lastModified,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
    })),
    ...DOC_DETAILS.map(({ slug }) => ({
      url: url(`/docs/${slug}`),
      lastModified,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
