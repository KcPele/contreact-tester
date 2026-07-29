import "server-only";

import { lookup, type LookupAddress } from "node:dns";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

export const MAX_OPENAPI_URL_BYTES = 5 * 1024 * 1024;
const MAX_URL_CHARS = 2_048;
const MAX_REDIRECTS = 3;
const DEFAULT_TIMEOUT_MS = 15_000;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export type OpenApiUrlFetchErrorCode =
  | "blocked"
  | "too-large"
  | "unsupported-content"
  | "timed-out"
  | "upstream";

export class OpenApiUrlFetchError extends Error {
  constructor(
    public readonly code: OpenApiUrlFetchErrorCode,
    message: string
  ) {
    super(message);
    this.name = "OpenApiUrlFetchError";
  }
}

const blockedAddresses = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10],
  ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) {
  blockedAddresses.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 128], ["::1", 128], ["64:ff9b::", 96],
  ["100::", 64], ["2001::", 32], ["2001:10::", 28], ["2001:20::", 28],
  ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7], ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blockedAddresses.addSubnet(network, prefix, "ipv6");
}

export function isPublicOpenApiAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blockedAddresses.check(address, "ipv4");
  if (family === 6) return !blockedAddresses.check(address, "ipv6");
  return false;
}

export function validateOpenApiImportUrl(value: string): URL {
  if (value.length > MAX_URL_CHARS) {
    throw new OpenApiUrlFetchError("blocked", "The URL is too long.");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new OpenApiUrlFetchError("blocked", "The URL is invalid.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new OpenApiUrlFetchError("blocked", "Only HTTP and HTTPS URLs are supported.");
  }
  if (url.username || url.password) {
    throw new OpenApiUrlFetchError("blocked", "URLs containing credentials are not supported.");
  }
  const hostname = url.hostname
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .toLowerCase();
  if (
    hostname === "localhost" || hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") || hostname.endsWith(".internal")
  ) {
    throw new OpenApiUrlFetchError("blocked", "Local network URLs are not supported.");
  }
  if (isIP(hostname) && !isPublicOpenApiAddress(hostname)) {
    throw new OpenApiUrlFetchError("blocked", "Private network URLs are not supported.");
  }
  url.hash = "";
  return url;
}

type AddressResolver = (
  hostname: string,
  callback: (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void
) => void;

export function createSafeLookup(
  resolveAddresses: AddressResolver = (hostname, callback) => {
    lookup(hostname, { all: true, verbatim: true }, callback);
  }
): LookupFunction {
  return (hostname, options, callback) => resolveAddresses(hostname, (error, addresses) => {
    if (error) {
      return options.all ? callback(error, []) : callback(error, "", 4);
    }
    if (addresses.length === 0 || addresses.some(({ address }) => !isPublicOpenApiAddress(address))) {
      const blockedError = new OpenApiUrlFetchError(
        "blocked",
        "The hostname resolves to a private network."
      );
      return options.all
        ? callback(blockedError, [])
        : callback(blockedError, "", 4);
    }
    if (options.all) return callback(null, addresses);
    const selected = addresses[0]!;
    callback(null, selected.address, selected.family);
  });
}

const safeLookup = createSafeLookup();

function isSupportedContentType(value: string | undefined): boolean {
  if (!value) return true;
  const mediaType = value.split(";", 1)[0]!.trim().toLowerCase();
  return mediaType.includes("json") || mediaType === "text/plain" ||
    mediaType === "application/octet-stream";
}

function readBoundedBody(response: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let bytes = 0;
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      response.destroy();
      reject(error);
    };
    response.on("data", (chunk: Buffer) => {
      bytes += chunk.byteLength;
      if (bytes > MAX_OPENAPI_URL_BYTES) {
        fail(new OpenApiUrlFetchError("too-large", "The specification exceeds 5 MB."));
        return;
      }
      chunks.push(chunk);
    });
    response.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks, bytes).toString("utf8"));
    });
    response.on("error", fail);
  });
}

type DownloadResult =
  | { kind: "document"; text: string }
  | { kind: "redirect"; location: string };

function downloadOnce(url: URL, signal: AbortSignal): Promise<DownloadResult> {
  return new Promise((resolve, reject) => {
    const requester = url.protocol === "https:" ? httpsRequest : httpRequest;
    const request = requester(url, {
      method: "GET",
      headers: {
        accept: "application/json, text/plain;q=0.9, application/octet-stream;q=0.5",
        "accept-encoding": "identity",
        "user-agent": "Contract-Tester-OpenAPI-Importer/1.0",
      },
      lookup: safeLookup,
      maxHeaderSize: 32 * 1024,
      signal,
    }, (response) => {
      const status = response.statusCode ?? 0;
      if (REDIRECT_STATUSES.has(status)) {
        const location = response.headers.location;
        response.resume();
        if (!location) {
          reject(new OpenApiUrlFetchError("upstream", "The redirect has no location."));
          return;
        }
        resolve({ kind: "redirect", location });
        return;
      }
      if (status < 200 || status >= 300) {
        response.resume();
        reject(new OpenApiUrlFetchError("upstream", `The upstream returned HTTP ${status}.`));
        return;
      }
      const declaredLength = Number(response.headers["content-length"]);
      if (Number.isFinite(declaredLength) && declaredLength > MAX_OPENAPI_URL_BYTES) {
        response.resume();
        reject(new OpenApiUrlFetchError("too-large", "The specification exceeds 5 MB."));
        return;
      }
      if (!isSupportedContentType(response.headers["content-type"])) {
        response.resume();
        reject(new OpenApiUrlFetchError("unsupported-content", "The URL did not return JSON text."));
        return;
      }
      if (response.headers["content-encoding"] && response.headers["content-encoding"] !== "identity") {
        response.resume();
        reject(new OpenApiUrlFetchError("unsupported-content", "Compressed responses are not supported."));
        return;
      }
      void readBoundedBody(response).then(
        (text) => resolve({ kind: "document", text }),
        reject
      );
    });
    request.on("error", reject);
    request.end();
  });
}

export async function fetchOpenApiFromUrl(
  value: string,
  options: { signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<{ text: string; sourceUrl: string }> {
  const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : timeoutSignal;
  let url = validateOpenApiImportUrl(value);

  try {
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
      const result = await downloadOnce(url, signal);
      if (result.kind === "document") return { text: result.text, sourceUrl: url.toString() };
      if (redirects === MAX_REDIRECTS) {
        throw new OpenApiUrlFetchError("upstream", "The URL redirected too many times.");
      }
      const next = validateOpenApiImportUrl(new URL(result.location, url).toString());
      if (url.protocol === "https:" && next.protocol !== "https:") {
        throw new OpenApiUrlFetchError("blocked", "HTTPS redirects may not downgrade to HTTP.");
      }
      url = next;
    }
  } catch (error) {
    if (error instanceof OpenApiUrlFetchError) throw error;
    if (timeoutSignal.aborted && !options.signal?.aborted) {
      throw new OpenApiUrlFetchError("timed-out", "The URL request timed out.");
    }
    throw new OpenApiUrlFetchError("upstream", "The URL could not be downloaded.");
  }
  throw new OpenApiUrlFetchError("upstream", "The URL could not be downloaded.");
}
