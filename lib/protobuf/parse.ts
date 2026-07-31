import { OpenApiImportError, type ParsedOperation, type ParsedSpec } from "@/lib/swagger/types";
import { stableHash } from "@/lib/swagger/hash";
import { compareCodeUnits } from "@/lib/testing/deterministic-order";

/**
 * Protobuf service definitions, read as gRPC contracts.
 *
 * A hand-written subset parser rather than a dependency: this reads `service`,
 * `rpc`, and `message` declarations and nothing else. Options, imports, custom
 * types from other files, and extensions are skipped and reported.
 *
 * That is enough for what Phase 8 needs — knowing which methods exist and what
 * shape their messages have, so drift detection and the spec lint work on a
 * `.proto` the same way they work on OpenAPI. Actually *calling* gRPC needs a
 * transport and belongs with Phase 12.
 */

const MAX_FILE_BYTES = 2_097_152;

export type ProtoField = {
  name: string;
  type: string;
  repeated: boolean;
  optional: boolean;
};

export type ProtoMessage = {
  name: string;
  fields: ProtoField[];
};

export type ProtoMethod = {
  service: string;
  name: string;
  requestType: string;
  responseType: string;
  clientStreaming: boolean;
  serverStreaming: boolean;
};

export type ParsedProto = {
  sourceId: string;
  sourceHash: string;
  packageName: string;
  services: string[];
  methods: ProtoMethod[];
  messages: ProtoMessage[];
  warnings: string[];
};

/** Scalar types that map cleanly onto JSON Schema. */
const SCALAR_TYPES: Record<string, { type: string; format?: string }> = {
  double: { type: "number" },
  float: { type: "number" },
  int32: { type: "integer" },
  sint32: { type: "integer" },
  sfixed32: { type: "integer" },
  uint32: { type: "integer" },
  fixed32: { type: "integer" },
  // 64-bit integers exceed JSON's safe range, so proto3 JSON encodes them as
  // strings. Declaring them as numbers here would invite silent precision loss.
  int64: { type: "string" },
  sint64: { type: "string" },
  sfixed64: { type: "string" },
  uint64: { type: "string" },
  fixed64: { type: "string" },
  bool: { type: "boolean" },
  string: { type: "string" },
  bytes: { type: "string" },
};

const COMMENTS = /\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const PACKAGE = /\bpackage\s+([A-Za-z0-9_.]+)\s*;/;
const SERVICE_BLOCK = /\bservice\s+([A-Za-z0-9_]+)\s*\{([\s\S]*?)\n\}/g;
const RPC =
  /\brpc\s+([A-Za-z0-9_]+)\s*\(\s*(stream\s+)?([A-Za-z0-9_.]+)\s*\)\s*returns\s*\(\s*(stream\s+)?([A-Za-z0-9_.]+)\s*\)/g;
const MESSAGE_BLOCK = /\bmessage\s+([A-Za-z0-9_]+)\s*\{([\s\S]*?)\n\}/g;
const FIELD =
  /^\s*(repeated\s+|optional\s+)?([A-Za-z0-9_.]+)\s+([A-Za-z0-9_]+)\s*=\s*\d+\s*(?:\[[^\]]*\])?\s*;/gm;

export function parseProtoText(text: string): ParsedProto {
  if (new TextEncoder().encode(text).byteLength > MAX_FILE_BYTES) {
    throw new OpenApiImportError("The proto file is larger than 2 MB.", "limit-exceeded");
  }
  const source = text.replace(COMMENTS, "");
  const warnings: string[] = [];

  if (!/\bsyntax\s*=\s*"proto3"/.test(source)) {
    warnings.push(
      "Only proto3 is understood. Field presence and defaults may be read incorrectly."
    );
  }
  if (/\bimport\s+/.test(source)) {
    warnings.push(
      "Imported definitions are not resolved. Messages from other files are treated as opaque."
    );
  }

  const services: string[] = [];
  const methods: ProtoMethod[] = [];
  for (const [, serviceName, body] of source.matchAll(SERVICE_BLOCK)) {
    services.push(serviceName);
    for (const [, name, clientStream, requestType, serverStream, responseType] of body.matchAll(
      RPC
    )) {
      methods.push({
        service: serviceName,
        name,
        requestType,
        responseType,
        clientStreaming: Boolean(clientStream),
        serverStreaming: Boolean(serverStream),
      });
    }
  }

  const messages: ProtoMessage[] = [];
  for (const [, name, body] of source.matchAll(MESSAGE_BLOCK)) {
    const fields: ProtoField[] = [];
    for (const [, modifier, type, fieldName] of body.matchAll(FIELD)) {
      if (type === "map") continue;
      fields.push({
        name: fieldName,
        type,
        repeated: modifier?.trim() === "repeated",
        optional: modifier?.trim() === "optional",
      });
    }
    messages.push({ name, fields });
  }

  if (methods.length === 0) {
    throw new OpenApiImportError("The proto file declares no rpc methods.", "empty-spec");
  }
  if (methods.some((method) => method.clientStreaming || method.serverStreaming)) {
    warnings.push(
      "Streaming methods are documented but cannot be executed by this tool yet."
    );
  }

  return {
    sourceId: `proto-${stableHash(source)}`,
    sourceHash: stableHash(text),
    packageName: PACKAGE.exec(source)?.[1] ?? "",
    services: [...new Set(services)].sort(compareCodeUnits),
    methods,
    messages,
    warnings,
  };
}

/** Converts one message to JSON Schema, resolving nested message references once. */
export function messageToJsonSchema(
  message: ProtoMessage,
  messages: readonly ProtoMessage[],
  depth = 0
): Record<string, unknown> {
  const properties: Record<string, unknown> = {};

  for (const field of message.fields) {
    const scalar = SCALAR_TYPES[field.type];
    let schema: Record<string, unknown>;
    if (scalar) {
      schema = { ...scalar };
    } else if (depth < 4) {
      const nested = messages.find(
        (entry) => entry.name === field.type.split(".").pop()
      );
      schema = nested
        ? messageToJsonSchema(nested, messages, depth + 1)
        : { type: "object" };
    } else {
      schema = { type: "object" };
    }
    properties[field.name] = field.repeated ? { type: "array", items: schema } : schema;
  }

  // Nothing is listed as required: proto3 has no required fields, every scalar
  // is present-with-default, and claiming otherwise would make the drift diff
  // report breaking changes that the wire format cannot express.
  return { type: "object", properties };
}

/**
 * Presents gRPC methods in the shape the rest of the app understands.
 *
 * Every method becomes a POST to `/<package>.<Service>/<Method>`, which is the
 * actual gRPC-over-HTTP2 path — so the documented contract matches reality even
 * though this tool cannot yet speak the transport.
 */
export function protoAsSpec(parsed: ParsedProto): ParsedSpec {
  const operations: ParsedOperation[] = parsed.methods.map((method) => {
    const request = parsed.messages.find((entry) => entry.name === method.requestType);
    const response = parsed.messages.find((entry) => entry.name === method.responseType);
    const service = parsed.packageName
      ? `${parsed.packageName}.${method.service}`
      : method.service;
    return {
      key: `${service}/${method.name}`,
      method: "POST",
      path: `/${service}/${method.name}`,
      operationId: method.name,
      summary: `${method.service}.${method.name}`,
      tag: method.service,
      serverUrls: [],
      bodyTemplate: "",
      pathParams: {},
      queryParams: [],
      parameterDefinitions: [],
      headers: {},
      ...(request
        ? {
            requestBodyDefinition: {
              required: true,
              contentType: "application/json",
              schema: messageToJsonSchema(request, parsed.messages),
            },
          }
        : {}),
      responses: [
        {
          status: "200",
          description: method.responseType,
          contentType: "application/json",
          ...(response
            ? { schema: messageToJsonSchema(response, parsed.messages) }
            : {}),
        },
      ],
      auth: [],
      warnings:
        method.clientStreaming || method.serverStreaming
          ? ["Streaming method — documented only; this tool cannot execute it."]
          : [],
    };
  });

  return {
    sourceId: parsed.sourceId,
    sourceHash: parsed.sourceHash,
    title: parsed.packageName || "gRPC service",
    version: "0.0.0",
    baseUrls: [],
    operations,
    warnings: parsed.warnings,
  };
}
