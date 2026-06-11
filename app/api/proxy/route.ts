import { NextResponse } from "next/server";
import { z } from "zod";

const proxyRequestSchema = z.object({
  url: z.url({ protocol: /^https?$/ }),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.string().optional(),
});

const HEADER_ALLOWLIST = new Set(["authorization", "content-type", "accept"]);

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

export async function POST(request: Request) {
  const parsed = proxyRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, status: 0, error: "Invalid proxy request" },
      { status: 200 }
    );
  }

  const { url, method, headers, body } = parsed.data;

  try {
    const upstream = await fetch(url, {
      method,
      headers: {
        "content-type": "application/json",
        ...allowlistHeaders(headers),
      },
      body: method === "GET" ? undefined : body,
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
