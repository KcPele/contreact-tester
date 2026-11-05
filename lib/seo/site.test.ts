import { afterEach, describe, expect, it, vi } from "vitest";
import { pageMetadata, siteUrl } from "./site";

afterEach(() => vi.unstubAllEnvs());

describe("siteUrl", () => {
  it("prefers NEXT_PUBLIC_APP_URL and adds a scheme when missing", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "audits.example.com");
    expect(siteUrl().origin).toBe("https://audits.example.com");
  });

  function clearUrlEnv() {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("PUBLIC_APP_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
  }

  it("falls back to localhost in development", () => {
    clearUrlEnv();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("PORT", "4000");
    expect(siteUrl().origin).toBe("http://localhost:4000");
  });

  it("falls back to the production domain in production builds", () => {
    clearUrlEnv();
    vi.stubEnv("NODE_ENV", "production");
    expect(siteUrl().origin).toBe("https://tester.kcpele.com");
  });
});

describe("pageMetadata", () => {
  it("sets canonical, Open Graph and Twitter fields", () => {
    const meta = pageMetadata({ title: "Docs", description: "Guides", path: "/docs" });
    expect(meta.alternates?.canonical).toBe("/docs");
    expect(meta.openGraph).toMatchObject({ title: "Docs", url: "/docs" });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
    expect(meta.robots).toBeUndefined();
  });

  it("marks workspace pages noindex but followable", () => {
    const meta = pageMetadata({ title: "Team", description: "x", path: "/team", noIndex: true });
    expect(meta.robots).toEqual({ index: false, follow: true });
  });
});
