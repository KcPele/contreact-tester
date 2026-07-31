import { parseJsonPreserving } from "@/lib/json";
import { OpenApiImportError, type ParsedOperation, type ParsedSpec } from "@/lib/swagger/types";
import { record } from "@/lib/swagger/parse-structures";
import { stableHash, stableJson } from "@/lib/swagger/hash";
import { compareCodeUnits } from "@/lib/testing/deterministic-order";

/**
 * AsyncAPI, read as message contracts.
 *
 * AsyncAPI describes an event-driven API: channels carry messages, and there is
 * no request/response pair to execute. Pretending otherwise would produce test
 * cases that cannot run.
 *
 * What *is* useful is the payload contract. Each operation is imported as a
 * documented message shape so schema assertions, drift detection, and the spec
 * lint all work on it — the parts of this tool that do not require sending a
 * request. Execution belongs with the Phase 12 protocol work.
 */

const MAX_FILE_BYTES = 5_242_880;
const MAX_CHANNELS = 500;

export type AsyncApiOperationKind = "send" | "receive";

export type AsyncApiMessage = {
  /** `send /user/signedup` — the operation key used everywhere else. */
  key: string;
  kind: AsyncApiOperationKind;
  channel: string;
  messageName: string;
  summary: string;
  payloadSchema: unknown;
};

export type ParsedAsyncApi = {
  sourceId: string;
  sourceHash: string;
  title: string;
  version: string;
  messages: AsyncApiMessage[];
  warnings: string[];
};

function stringAt(value: unknown, key: string): string | undefined {
  const node = record(value);
  const entry = node?.[key];
  return typeof entry === "string" ? entry : undefined;
}

/** AsyncAPI 3 nests the payload one level deeper than 2.x. */
function payloadOf(message: unknown): unknown {
  const node = record(message);
  if (!node) return undefined;
  if (node.payload !== undefined) return node.payload;
  const oneOf = node.oneOf;
  if (Array.isArray(oneOf) && oneOf.length > 0) return record(oneOf[0])?.payload;
  return undefined;
}

function messagesOfChannel(channel: unknown): Array<{ name: string; message: unknown }> {
  const node = record(channel);
  if (!node) return [];
  const messages = record(node.messages);
  if (messages) {
    return Object.entries(messages).map(([name, message]) => ({ name, message }));
  }
  // AsyncAPI 2.x hangs a single message off publish/subscribe instead.
  return ["publish", "subscribe"].flatMap((verb) => {
    const operation = record(node[verb]);
    const message = operation?.message;
    return message === undefined ? [] : [{ name: verb, message }];
  });
}

export function parseAsyncApiText(text: string): ParsedAsyncApi {
  if (new TextEncoder().encode(text).byteLength > MAX_FILE_BYTES) {
    throw new OpenApiImportError("The specification is larger than 5 MB.", "limit-exceeded");
  }
  let raw: unknown;
  try {
    raw = parseJsonPreserving(text.replace(/^﻿/, ""));
  } catch {
    throw new OpenApiImportError("The file is not valid JSON.", "invalid-json");
  }
  const root = record(raw);
  if (!root) throw new OpenApiImportError("The specification is empty.", "empty-spec");
  const version = typeof root.asyncapi === "string" ? root.asyncapi : undefined;
  if (!version) {
    throw new OpenApiImportError(
      "Not an AsyncAPI document — the `asyncapi` version field is missing.",
      "unsupported-version"
    );
  }
  if (!version.startsWith("2.") && !version.startsWith("3.")) {
    throw new OpenApiImportError(
      `AsyncAPI ${version} is not supported. Use 2.x or 3.x.`,
      "unsupported-version"
    );
  }

  const warnings: string[] = [];
  const channels = record(root.channels) ?? {};
  const channelNames = Object.keys(channels).sort(compareCodeUnits);
  if (channelNames.length > MAX_CHANNELS) {
    warnings.push(`Only the first ${MAX_CHANNELS} channels were imported.`);
  }

  const messages: AsyncApiMessage[] = [];
  for (const channelName of channelNames.slice(0, MAX_CHANNELS)) {
    const channel = channels[channelName];
    for (const { name, message } of messagesOfChannel(channel)) {
      const payload = payloadOf(message);
      if (payload === undefined) {
        warnings.push(`Message "${name}" on ${channelName} declares no payload schema.`);
      }
      // 2.x `publish` means the application publishes, so a consumer receives.
      const kind: AsyncApiOperationKind = name === "publish" ? "receive" : "send";
      messages.push({
        key: `${kind} ${channelName}`,
        kind,
        channel: channelName,
        messageName: stringAt(message, "name") ?? name,
        summary: stringAt(message, "summary") ?? stringAt(channel, "description") ?? "",
        payloadSchema: payload,
      });
    }
  }

  if (messages.length === 0) {
    throw new OpenApiImportError("The document declares no channels.", "empty-spec");
  }

  return {
    sourceId: `asyncapi-${stableHash(stableJson({ title: root.info, version }))}`,
    sourceHash: stableHash(text),
    title: stringAt(root.info, "title") ?? "AsyncAPI",
    version: stringAt(root.info, "version") ?? "0.0.0",
    messages,
    warnings,
  };
}

/**
 * Presents AsyncAPI messages in the shape the rest of the app understands.
 *
 * The method is a marker, not an HTTP verb: these operations are never sent.
 * Modelling them as documented responses is what lets the spec lint and the
 * drift diff read message payloads without either knowing about AsyncAPI.
 */
export function asyncApiAsSpec(parsed: ParsedAsyncApi): ParsedSpec {
  const operations: ParsedOperation[] = parsed.messages.map((message) => ({
    key: message.key,
    method: "GET",
    path: message.channel.startsWith("/") ? message.channel : `/${message.channel}`,
    operationId: message.messageName,
    summary: message.summary || `${message.kind} ${message.messageName}`,
    tag: "messages",
    serverUrls: [],
    bodyTemplate: "",
    pathParams: {},
    queryParams: [],
    parameterDefinitions: [],
    headers: {},
    responses: [
      {
        status: "200",
        description: `${message.kind === "send" ? "Published" : "Received"} message payload`,
        contentType: "application/json",
        ...(message.payloadSchema !== undefined ? { schema: message.payloadSchema } : {}),
      },
    ],
    auth: [],
    warnings: [
      "AsyncAPI messages are documented, not executable. Assertions describe the payload contract; nothing is sent.",
    ],
  }));

  return {
    sourceId: parsed.sourceId,
    sourceHash: parsed.sourceHash,
    title: parsed.title,
    version: parsed.version,
    baseUrls: [],
    operations,
    warnings: parsed.warnings,
  };
}
