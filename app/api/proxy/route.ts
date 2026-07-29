import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { UAParser } from "ua-parser-js";
import { isSameOriginMockTarget, resolveProxiedMock } from "@/lib/mock/proxy-mock";

const proxyRequestSchema = z.object({
  url: z.url({ protocol: /^https?$/ }),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.string().optional(),
});

const HEADER_ALLOWLIST = new Set(["authorization", "content-type", "accept"]);
const RESPONSE_HEADER_BLOCKLIST = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

function allowlistHeaders(headers: Record<string, string> = {}) {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase();
    if (HEADER_ALLOWLIST.has(lower) || lower.startsWith("x-")) {
      out[lower] = value;
    }
  }
  return out;
}

function responseHeaders(headers: Headers) {
  const entries: Record<string, string> = {};
  for (const [name, value] of headers.entries()) {
    if (RESPONSE_HEADER_BLOCKLIST.has(name)) continue;
    entries[name] = name === "set-cookie" ? "[REDACTED]" : value;
  }
  return entries;
}

const md5 = (data: string) => createHash("md5").update(data).digest("hex");
const sha256Salted = (data: string) =>
  createHash("sha256")
    .update(data + (process.env.DATA_HASH_SALT ?? "default-salt"))
    .digest("hex");

/**
 * Build the x-api-browser-info header some backends expect on every request
 * (mirrors the qrrent admin dashboard's server-side format exactly — same
 * field names, ua-parser device block, md5 fingerprint, salted sha256
 * hashes).
 */
function buildBrowserInfo(request: Request, method: string, url: string) {
  const h = request.headers;
  const userAgent = h.get("user-agent") ?? "";
  const acceptLanguage = h.get("accept-language");
  const ip =
    h.get("cf-connecting-ip") ??
    h.get("x-real-ip") ??
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "127.0.0.1";
  const ua = new UAParser(userAgent).getResult();
  const protocol = h.get("x-forwarded-proto") ?? "http";

  let path = url;
  try {
    path = new URL(url).pathname;
  } catch {
    // keep raw url
  }

  return {
    device: {
      browser: {
        name: ua.browser.name ?? "unknown",
        version: ua.browser.version ?? "unknown",
        major: ua.browser.major ?? "unknown",
      },
      os: {
        name: ua.os.name ?? "unknown",
        version: ua.os.version ?? "unknown",
      },
      device: {
        model: ua.device.model ?? "unknown",
        vendor: ua.device.vendor ?? "unknown",
        type: ua.device.type ?? "desktop",
      },
      engine: {
        name: ua.engine.name ?? "unknown",
        version: ua.engine.version ?? "unknown",
      },
      cpu: { architecture: ua.cpu.architecture ?? "unknown" },
      isMobile: ua.device.type === "mobile",
      isTablet: ua.device.type === "tablet",
      isDesktop: ua.device.type === undefined,
      isBot: false,
    },
    ip,
    ipHash: sha256Salted(ip),
    userAgent: userAgent || "unknown",
    userAgentHash: userAgent ? sha256Salted(userAgent) : "unknown",
    acceptLanguage,
    acceptEncoding: h.get("accept-encoding"),
    dnt: h.get("dnt"),
    secFetchSite: h.get("sec-fetch-site"),
    secFetchMode: h.get("sec-fetch-mode"),
    secFetchDest: h.get("sec-fetch-dest"),
    referer: h.get("referer"),
    connection: h.get("connection"),
    protocol,
    secure: protocol === "https",
    fingerprint: md5(`${userAgent}${ip}${acceptLanguage || ""}`),
    timestamp: new Date().toISOString(),
    method,
    path,
  };
}

export async function POST(request: Request) {
  const parsed = proxyRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, status: 0, error: "Invalid proxy request" },
      { status: 200 }
    );
  }

  const { url, method, headers, body } = parsed.data;
  const forwarded = allowlistHeaders(headers);
  if (!forwarded["x-api-browser-info"]) {
    forwarded["x-api-browser-info"] = JSON.stringify(
      buildBrowserInfo(request, method, url)
    );
  }

  // A target pointing back at this app's own mock is resolved in process: a
  // server-side fetch carries no cookie, so it would otherwise be rejected as
  // unauthenticated and the app could not use its own mock.
  if (isSameOriginMockTarget(url, request.url)) {
    const mocked = await resolveProxiedMock(url, method);
    return NextResponse.json(mocked);
  }

  try {
    const upstream = await fetch(url, {
      method,
      headers: {
        "content-type": "application/json",
        ...forwarded,
      },
      body:
        method === "GET" || method === "HEAD" || method === "OPTIONS"
          ? undefined
          : body,
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });

    // Return the raw body text — the client parses it losslessly so
    // uint256-sized numbers keep full precision (JSON.parse would corrupt
    // anything above 2^53).
    const bodyText = await upstream.text();
    return NextResponse.json({
      ok: upstream.ok,
      status: upstream.status,
      headers: responseHeaders(upstream.headers),
      bodyText,
    });
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "TimeoutError";
    return NextResponse.json({
      ok: false,
      status: 0,
      error: isTimeout
        ? "Request timed out after 30s"
        : `Could not reach ${url} — is the backend running?`,
    });
  }
}
