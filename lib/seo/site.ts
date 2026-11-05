import type { Metadata } from "next";

/**
 * Single source of truth for search/social metadata. Page files call
 * `pageMetadata` so titles, canonical URLs, Open Graph and robots rules stay
 * consistent; the root layout uses `SITE` for defaults and `metadataBase`.
 */
export const SITE = {
  name: "Tester",
  shortName: "Tester",
  /** Production origin; overridden by NEXT_PUBLIC_APP_URL / PUBLIC_APP_URL. */
  url: "https://tester.kcpele.com",
  tagline: "API security audits, testing and automations",
  description:
    "Audit backend APIs and frontend apps for security issues, test endpoints and smart contracts, and automate scans on a schedule or every GitHub push. Export reports as PDF, HTML, SARIF, JUnit, CSV or Markdown.",
  keywords: [
    "API security scanner",
    "API security audit",
    "OWASP API Top 10",
    "OpenAPI audit",
    "Swagger import",
    "Postman import",
    "HAR import",
    "frontend security audit",
    "Next.js security headers",
    "dependency vulnerability scan",
    "OSV",
    "SARIF report",
    "API contract testing",
    "smart contract testing",
    "SIWE",
    "GitHub push automation",
  ],
} as const;

function normalizeUrl(raw: string | undefined): URL | undefined {
  if (!raw) return undefined;
  try {
    return new URL(raw.startsWith("http") ? raw : `https://${raw}`);
  } catch {
    return undefined;
  }
}

/**
 * Public origin used for canonical links, the sitemap and OG image URLs.
 * Most pages are prerendered during `next build`, so this is read at build
 * time: production builds fall back to SITE.url rather than localhost, which
 * social crawlers can't reach.
 */
export function siteUrl(): URL {
  return (
    normalizeUrl(process.env.NEXT_PUBLIC_APP_URL) ??
    normalizeUrl(process.env.PUBLIC_APP_URL) ??
    normalizeUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL) ??
    (process.env.NODE_ENV === "production"
      ? new URL(SITE.url)
      : new URL(`http://localhost:${process.env.PORT ?? 3000}`))
  );
}

type PageMetadataInput = {
  title: string;
  description: string;
  /** Route path, used for the canonical URL and og:url. */
  path: string;
  /**
   * Workspace pages render per-user data and have nothing for a crawler; keep
   * them out of the index while still letting crawlers follow their links.
   */
  noIndex?: boolean;
};

export function pageMetadata({ title, description, path, noIndex }: PageMetadataInput): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: SITE.name, type: "website" },
    twitter: { card: "summary_large_image", title, description },
    ...(noIndex ? { robots: { index: false, follow: true } } : {}),
  };
}

/** Public, indexable routes listed in the sitemap (docs pages are added separately). */
export const PUBLIC_ROUTES = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/docs", priority: 0.8, changeFrequency: "weekly" },
  { path: "/login", priority: 0.3, changeFrequency: "yearly" },
  { path: "/signup", priority: 0.5, changeFrequency: "yearly" },
] as const;

/** Route prefixes crawlers should skip: APIs and per-user workspace pages. */
export const PRIVATE_PREFIXES = [
  "/api/",
  "/dashboard",
  "/team",
  "/contract/",
  "/backends",
  "/testing",
  "/audits",
  "/automations",
] as const;
