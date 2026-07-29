import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requireSession } from "@/lib/auth/guards";
import {
  fetchOpenApiFromUrl,
  OpenApiUrlFetchError,
  type OpenApiUrlFetchErrorCode,
} from "@/lib/swagger/fetch-url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_REQUEST_BYTES = 4_096;

const requestSchema = z.strictObject({
  url: z.string().trim().min(1).max(2_048).refine(
    (value) => /^https?:\/\//i.test(value),
    "Expected an HTTP or HTTPS URL"
  ),
});

const STATUS_BY_CODE: Record<OpenApiUrlFetchErrorCode, number> = {
  blocked: 400,
  "too-large": 413,
  "unsupported-content": 415,
  "timed-out": 504,
  upstream: 502,
};

const MESSAGE_BY_CODE: Record<OpenApiUrlFetchErrorCode, string> = {
  blocked: "The URL must point to a public HTTP or HTTPS address.",
  "too-large": "The specification is larger than 5 MB.",
  "unsupported-content": "The URL did not return an uncompressed JSON document.",
  "timed-out": "The specification URL timed out.",
  upstream: "The specification could not be downloaded from that URL.",
};

export async function POST(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return jsonError("Expected an application/json request body", 415);
  }

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
    return jsonError("Request body is too large", 413);
  }
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_REQUEST_BYTES) {
    return jsonError("Request body is too large", 413);
  }
  let body: unknown;
  try {
    body = JSON.parse(rawBody) as unknown;
  } catch {
    return jsonError("Invalid JSON request body", 400);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return jsonError("Enter a valid HTTP or HTTPS specification URL", 400);

  try {
    const result = await fetchOpenApiFromUrl(parsed.data.url, { signal: request.signal });
    return jsonOk(result);
  } catch (error) {
    const code = error instanceof OpenApiUrlFetchError ? error.code : "upstream";
    return jsonError(MESSAGE_BY_CODE[code], STATUS_BY_CODE[code]);
  }
}
