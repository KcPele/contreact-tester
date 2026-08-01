/**
 * W3C trace context on every request.
 *
 * A failing test tells you *that* an endpoint broke. The server's traces tell
 * you *where*. Without a shared identifier those are two separate
 * investigations, and correlating them means guessing from timestamps.
 *
 * So each request carries a `traceparent`, and the id is recorded in the run
 * evidence. A failed assertion then links straight to the span that produced
 * it — which is the entire point of emitting one.
 *
 * This deliberately does **not** pull in the OpenTelemetry SDK. The header is a
 * documented 55-character format, and generating it needs no dependency, no
 * exporter, and no collector. Anything that reads W3C trace context — which is
 * every modern tracing backend — picks it up.
 */

export const TRACEPARENT_HEADER = "traceparent";
export const TRACESTATE_HEADER = "tracestate";

/** `00` is the only version defined, and the only one we emit. */
const VERSION = "00";

/** Sampled. An unsampled trace nobody keeps is of no use for correlation. */
const SAMPLED_FLAGS = "01";

const TRACEPARENT =
  /^(?<version>[\da-f]{2})-(?<traceId>[\da-f]{32})-(?<spanId>[\da-f]{16})-(?<flags>[\da-f]{2})$/;

export type TraceContext = {
  traceId: string;
  spanId: string;
  traceparent: string;
};

function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(buffer);
  return Array.from(buffer, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * A fresh trace for one request.
 *
 * Each request gets its own trace rather than sharing one across a run: a suite
 * is not a distributed transaction, and grouping fifty unrelated calls under
 * one trace id makes every one of them harder to find.
 */
export function createTraceContext(): TraceContext {
  const traceId = randomHex(16);
  const spanId = randomHex(8);
  return {
    traceId,
    spanId,
    traceparent: `${VERSION}-${traceId}-${spanId}-${SAMPLED_FLAGS}`,
  };
}

export function parseTraceparent(value: string | undefined): TraceContext | undefined {
  if (!value) return undefined;
  const match = TRACEPARENT.exec(value.trim());
  if (!match?.groups) return undefined;
  const { traceId, spanId } = match.groups;
  // All-zero ids are explicitly invalid in the specification, and a backend
  // that echoes one back has not really traced anything.
  if (/^0+$/.test(traceId) || /^0+$/.test(spanId)) return undefined;
  return { traceId, spanId, traceparent: value.trim() };
}

/**
 * The trace a response belongs to.
 *
 * A server that continues the trace echoes the header back, sometimes with its
 * own span id. That echo is preferred over the id we generated, because it is
 * the one the backend actually recorded against.
 */
export function traceFromExchange(input: {
  requestHeaders: Record<string, string>;
  responseHeaders?: Record<string, string>;
}): TraceContext | undefined {
  const find = (headers: Record<string, string> | undefined) => {
    if (!headers) return undefined;
    const key = Object.keys(headers).find(
      (name) => name.toLowerCase() === TRACEPARENT_HEADER
    );
    return key === undefined ? undefined : headers[key];
  };
  return parseTraceparent(find(input.responseHeaders)) ?? parseTraceparent(find(input.requestHeaders));
}

export type TraceLinkTemplate = {
  /** e.g. `https://grafana.example.com/explore?traceId={traceId}` */
  urlTemplate: string;
  label: string;
};

/**
 * Builds a link into whatever tracing backend a team runs.
 *
 * A template rather than an integration: every backend has a different URL
 * shape, and hard-coding one vendor would be a worse answer than a string
 * somebody fills in once.
 */
export function traceLink(
  context: TraceContext,
  template: TraceLinkTemplate | undefined
): string | undefined {
  if (!template?.urlTemplate.includes("{traceId}")) return undefined;
  return template.urlTemplate
    .replace("{traceId}", encodeURIComponent(context.traceId))
    .replace("{spanId}", encodeURIComponent(context.spanId));
}
