import type { ProbeResponse } from "../types";

export type FrameworkSignal = { framework: string; evidence: string; version?: string };

const SIGNALS: Array<{ framework: string; test: (html: string, headers: Record<string, string>) => string | null }> = [
  { framework: "Next.js", test: (html, headers) =>
      /next\.js/i.test(headers["x-powered-by"] ?? "") ? "x-powered-by header"
      : html.includes("__NEXT_DATA__") ? "__NEXT_DATA__ script (pages router)"
      : html.includes("/_next/static/") ? "/_next/static assets"
      : html.includes("self.__next_f") ? "React Server Components payload" : null },
  { framework: "TanStack Start", test: (html) =>
      /\$_TSR|__TSR_|tsr-scripts|@tanstack\/react-router/.test(html) ? "TanStack Router hydration markers" : null },
  { framework: "Remix / React Router", test: (html) =>
      /__remixContext|__reactRouterContext|window\.__remix/.test(html) ? "Remix context script" : null },
  { framework: "Nuxt", test: (html) => (/__NUXT__|\/_nuxt\//.test(html) ? "Nuxt payload or /_nuxt assets" : null) },
  { framework: "Gatsby", test: (html) => (/___gatsby|\/page-data\//.test(html) ? "Gatsby root" : null) },
  { framework: "Astro", test: (html) => (/astro-island|\/_astro\//.test(html) ? "Astro islands" : null) },
  { framework: "SvelteKit", test: (html) => (/__sveltekit|\/_app\/immutable\//.test(html) ? "SvelteKit assets" : null) },
  { framework: "Vite SPA", test: (html) => (/<script type="module"[^>]+src="\/assets\/index-[\w-]+\.js"/.test(html) ? "Vite hashed entry" : null) },
  { framework: "Create React App", test: (html) => (/\/static\/js\/main\.[a-f0-9]+\.js/.test(html) ? "CRA main bundle" : null) },
];

export function detectFramework(response: ProbeResponse): FrameworkSignal | null {
  for (const signal of SIGNALS) {
    const evidence = signal.test(response.body, response.headers);
    if (!evidence) continue;
    const version = signal.framework === "Next.js"
      ? response.body.match(/"buildId"[^}]*?"version":"([\d.]+)"/)?.[1] ?? response.headers["x-nextjs-version"]
      : undefined;
    return { framework: signal.framework, evidence, ...(version ? { version } : {}) };
  }
  return null;
}

export type ScriptRef = { src: string; integrity: boolean; crossOrigin: boolean };

/** Script tags on the page, resolved to absolute URLs. */
export function scriptRefs(html: string, pageUrl: string): ScriptRef[] {
  const page = new URL(pageUrl);
  const refs: ScriptRef[] = [];
  for (const match of html.matchAll(/<script\b([^>]*)\bsrc=["']([^"']+)["']([^>]*)>/gi)) {
    const attributes = `${match[1]} ${match[3]}`;
    try {
      const url = new URL(match[2]!, page);
      refs.push({
        src: url.toString(),
        integrity: /\bintegrity=/i.test(attributes),
        crossOrigin: url.origin !== page.origin,
      });
    } catch {
      // ignore malformed src
    }
    if (refs.length >= 60) break;
  }
  return refs;
}

export function inlineScripts(html: string): string[] {
  return [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1] ?? "")
    .filter((body) => body.trim().length > 0)
    .slice(0, 40);
}
