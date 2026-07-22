import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { serializeSafeModelCatalogue } from "@/lib/ai/catalogue";
import { AiGatewayError } from "@/lib/ai/errors";
import { loadConfiguredOpenRouterModels } from "@/lib/ai/openrouter/catalogue-service";
import { readOpenRouterConfiguration } from "@/lib/ai/openrouter/config";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requireSession } from "@/lib/auth/guards";

const getCachedModels = unstable_cache(
  loadConfiguredOpenRouterModels,
  ["openrouter-model-catalogue-v1"],
  { revalidate: 300, tags: ["openrouter-model-catalogue"] }
);

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  let configuration;
  try {
    configuration = readOpenRouterConfiguration();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: "AI model catalogue is unavailable.",
        data: { configured: true, models: [] },
      },
      { status: 503 }
    );
  }

  if (!configuration.configured) {
    return jsonOk({ configured: false, models: [] });
  }

  try {
    const models = serializeSafeModelCatalogue(await getCachedModels());
    return jsonOk({ configured: true, models });
  } catch (error) {
    const status = error instanceof AiGatewayError && error.code === "timed_out"
      ? 504
      : 502;
    return NextResponse.json(
      {
        ok: false,
        error: "AI model catalogue is unavailable.",
        data: { configured: true, models: [] },
      },
      { status }
    );
  }
}
