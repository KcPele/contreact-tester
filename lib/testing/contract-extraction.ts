import { resolveReturnPath } from "./contract-assertions";
import { normalizeChainValue } from "./contract-values";
import type { ContractCallOutcome } from "./contract-types";
import type {
  ResponseExtraction,
  ResponseExtractionResult,
  RuntimeVariable,
  RuntimeVariableContext,
} from "./extraction";
import { immutableSnapshot } from "./snapshots";
import type { RuntimeValue } from "./extraction";

/**
 * Extracting variables out of a contract call.
 *
 * This is what makes a hybrid workflow possible: a token id decoded from a
 * write's event, or an address returned by a read, becomes an ordinary runtime
 * variable that a later HTTP step can template into a request. It deliberately
 * reuses `ResponseExtraction` and `RuntimeVariable` so both domains feed one
 * variable scope rather than two that must be reconciled.
 */

export type ContractExtractionSource =
  | { kind: "contract-return"; path?: string }
  | { kind: "contract-event"; name: string; arg: string; occurrence?: number }
  | { kind: "contract-receipt"; field: "status" | "gasUsed" | "confirmations" };

export type ContractExtraction = Omit<ResponseExtraction, "source"> & {
  source: ContractExtractionSource;
};

function describe(source: ContractExtractionSource): string {
  switch (source.kind) {
    case "contract-return":
      return source.path ? `return.${source.path}` : "return";
    case "contract-event":
      return `event.${source.name}.${source.arg}`;
    case "contract-receipt":
      return `receipt.${source.field}`;
  }
}

function failure(
  extraction: ContractExtraction,
  message: string
): ResponseExtractionResult {
  return {
    success: false,
    extractionId: extraction.id,
    variable: extraction.variable,
    source: describe(extraction.source),
    code: "missing",
    message,
  };
}

function readSource(
  outcome: ContractCallOutcome,
  source: ContractExtractionSource
): { ok: true; value: unknown } | { ok: false; message: string } {
  switch (source.kind) {
    case "contract-return": {
      if (outcome.returnValue === undefined) {
        return { ok: false, message: "The call produced no return value" };
      }
      const resolved = resolveReturnPath(outcome.returnValue, source.path);
      return resolved.ok
        ? { ok: true, value: resolved.value }
        : { ok: false, message: resolved.message };
    }
    case "contract-event": {
      const logs = outcome.receipt?.logs ?? [];
      if (logs.length === 0) {
        return {
          ok: false,
          // Simulation never mines, so there is no receipt and no logs.
          message: outcome.mode === "write"
            ? "The transaction emitted no decodable logs"
            : `Events are only available in write mode — this step ran as ${outcome.mode}`,
        };
      }
      const matching = logs.filter((log) => log.name === source.name);
      const index = source.occurrence ?? 0;
      const log = matching[index];
      if (!log) {
        return {
          ok: false,
          message: `No ${source.name} event at occurrence ${index} — ${matching.length} were emitted`,
        };
      }
      const args = log.args as Record<string, unknown> | undefined;
      if (!args || !(source.arg in args)) {
        return { ok: false, message: `Event ${source.name} has no argument "${source.arg}"` };
      }
      return { ok: true, value: args[source.arg] };
    }
    case "contract-receipt": {
      const receipt = outcome.receipt;
      if (!receipt) {
        return { ok: false, message: "No receipt — only a mined write produces one" };
      }
      return { ok: true, value: receipt[source.field] };
    }
  }
}

export function extractContractVariable(
  outcome: ContractCallOutcome,
  extraction: ContractExtraction
): ResponseExtractionResult {
  const read = readSource(outcome, extraction.source);
  if (!read.ok) return failure(extraction, read.message);

  // Chain values are normalised before they become variables, so a bigint
  // never reaches a template, a report, or persisted state.
  const value = normalizeChainValue(read.value) as RuntimeValue;
  const variable: RuntimeVariable = {
    name: extraction.variable,
    value,
    displayValue: extraction.secret ? "«redacted»" : value,
    secret: extraction.secret ?? false,
    source: describe(extraction.source),
  };
  return { success: true, extractionId: extraction.id, variable };
}

export function applyContractExtractions(
  context: RuntimeVariableContext,
  outcome: ContractCallOutcome,
  extractions: readonly ContractExtraction[]
): { context: RuntimeVariableContext; results: ResponseExtractionResult[] } {
  const next: Record<string, RuntimeVariable> = structuredClone(context);
  const results = extractions.map((extraction) => {
    const result = extractContractVariable(outcome, extraction);
    if (result.success) next[result.variable.name] = result.variable;
    return result;
  });
  return immutableSnapshot({ context: next, results });
}
