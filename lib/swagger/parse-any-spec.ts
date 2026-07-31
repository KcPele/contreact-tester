import { asyncApiAsSpec, parseAsyncApiText } from "@/lib/asyncapi/parse";
import { parseProtoText, protoAsSpec } from "@/lib/protobuf/parse";
import { parseOpenApiText } from "./parse";
import { OpenApiImportError, type ParsedSpec } from "./types";

/**
 * One entry point for every supported description format.
 *
 * The format is detected from the content rather than the file extension: a
 * `.json` file can be OpenAPI, Swagger, or AsyncAPI, and an extension is a
 * guess about a file rather than a fact about it.
 *
 * Everything ends up as a `ParsedSpec`, so import, drift detection, and the
 * spec lint all work on AsyncAPI and Protobuf without knowing they exist.
 */

export type SpecFormat = "openapi" | "asyncapi" | "protobuf";

export type DetectedSpec = {
  format: SpecFormat;
  spec: ParsedSpec;
  /** True when the format describes messages that this tool cannot send. */
  documentationOnly: boolean;
};

export function detectSpecFormat(text: string): SpecFormat {
  const head = text.slice(0, 4_000);
  if (/^\s*syntax\s*=|^\s*service\s+\w+\s*\{/m.test(head)) return "protobuf";
  if (/"asyncapi"\s*:/.test(head)) return "asyncapi";
  return "openapi";
}

export function parseAnySpecText(text: string): DetectedSpec {
  const format = detectSpecFormat(text);
  if (format === "protobuf") {
    return { format, spec: protoAsSpec(parseProtoText(text)), documentationOnly: true };
  }
  if (format === "asyncapi") {
    return { format, spec: asyncApiAsSpec(parseAsyncApiText(text)), documentationOnly: true };
  }
  return { format, spec: parseOpenApiText(text), documentationOnly: false };
}

/** A reader-facing note about what an imported format can and cannot do. */
export function formatNote(format: SpecFormat): string | undefined {
  if (format === "asyncapi") {
    return "AsyncAPI describes messages, not request/response pairs. Payload contracts are imported so schema assertions and drift detection work; nothing is sent.";
  }
  if (format === "protobuf") {
    return "gRPC methods are imported as documented contracts. This tool cannot speak the gRPC transport yet, so they are not executable.";
  }
  return undefined;
}

export { OpenApiImportError };
