import { z } from "zod";
import { AiGatewayError } from "@/lib/ai/errors";
import { OpenRouterClient } from "@/lib/ai/openrouter/client";
import { readOpenRouterConfiguration } from "@/lib/ai/openrouter/config";
import {
  AI_DRAFT_LIMITS,
  AI_DRAFT_PRIVACY,
  AI_DRAFT_PROVIDER,
  readAiDraftModel,
} from "@/lib/ai/draft-policy";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requireSession } from "@/lib/auth/guards";
import { stableHash } from "@/lib/swagger/hash";
import { contractOperationFromAbi } from "@/lib/testing/ai/contract-operation";
import { generateAiContractDrafts } from "@/lib/testing/ai/generate-contract-tests";
import { aiErrorResponse } from "../error-response";
import type { Abi } from "abitype";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Contract drafting from an ABI.
 *
 * The caller supplies the contract's public facts — name, chain, ABI — and the
 * goals. Model, budget, routing, and privacy stay server policy, exactly as for
 * HTTP drafts, so a crafted request cannot widen spend or weaken data handling.
 *
 * The deployed address is not accepted. It would add nothing to a draft and
 * only widens what a prompt carries.
 */

const MAX_CONTRACT_DRAFT_CHARS = 512_000;

const requestSchema = z.strictObject({
  contractId: z.string().trim().min(1).max(160),
  contractName: z.string().trim().min(1).max(200),
  chainId: z.number().int().positive(),
  abi: z.array(z.unknown()).min(1).max(2_000),
  goals: z.array(z.enum(["happy-path", "negative", "boundary", "revert"])).min(1).max(4),
});

export async function POST(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_CONTRACT_DRAFT_CHARS) {
    return jsonError("Request body is too large", 413);
  }
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return jsonError("Expected an application/json request body", 415);
  }

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_CONTRACT_DRAFT_CHARS) {
      return jsonError("Request body is too large", 413);
    }
    body = JSON.parse(text) as unknown;
  } catch {
    return jsonError("Invalid JSON request body", 400);
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid contract draft request", 400);

  const draftError = (error: unknown) =>
    aiErrorResponse(error, "AI contract draft generation failed.");

  let configuration;
  try {
    configuration = readOpenRouterConfiguration();
  } catch {
    return draftError(
      new AiGatewayError({ code: "configuration_error", message: "Invalid AI configuration." })
    );
  }
  if (!configuration.configured) {
    return draftError(
      new AiGatewayError({ code: "configuration_error", message: "AI is not configured." })
    );
  }

  try {
    const operation = contractOperationFromAbi({
      contractId: parsed.data.contractId,
      contractName: parsed.data.contractName,
      chainId: parsed.data.chainId,
      abi: parsed.data.abi as Abi,
    });
    const result = await generateAiContractDrafts(
      {
        model: readAiDraftModel(),
        fallbackModels: [],
        operation,
        goals: parsed.data.goals,
        limits: {
          maxCases: AI_DRAFT_LIMITS.maxCases,
          maxAssertionsPerCase: AI_DRAFT_LIMITS.maxAssertionsPerCase,
          maxOutputTokens: AI_DRAFT_LIMITS.maxOutputTokens,
          maxTotalTokens: AI_DRAFT_LIMITS.maxTotalTokens,
          maxCostUsd: AI_DRAFT_LIMITS.maxCostUsd,
          timeoutMs: AI_DRAFT_LIMITS.timeoutMs,
        },
        provider: AI_DRAFT_PROVIDER,
        privacy: AI_DRAFT_PRIVACY,
      },
      new OpenRouterClient(configuration.config),
      {
        userId: `ai-user-${stableHash(`${session.teamId}:${session.userId}`)}`,
        signal: request.signal,
      }
    );
    return jsonOk(result);
  } catch (error) {
    return draftError(error);
  }
}
