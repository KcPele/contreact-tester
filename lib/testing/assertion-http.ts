import { compileSafeRegex, MAX_REGEX_INPUT_LENGTH } from "./assertion-safety";
import { makeAssertionResult } from "./assertion-result";
import type { AssertionResult, DeclarativeApiAssertion, TestResponseRecord } from "./types";

export function headerValue(
  headers: Record<string, string>, name: string
): { found: boolean; value?: string } {
  const target = name.toLocaleLowerCase("en-US");
  const key = Object.keys(headers).find((candidate) =>
    candidate.toLocaleLowerCase("en-US") === target
  );
  return key === undefined ? { found: false } : { found: true, value: headers[key] };
}

type Cookie = { name: string; attributes: Record<string, string | true> };

function parseCookies(header: string | undefined): Cookie[] | undefined {
  if (header === undefined || header === "[REDACTED]") return undefined;
  const records = header.split(/,(?=\s*[!#$%&'*+.^_`|~0-9A-Za-z-]+=)/);
  return records.map((record) => {
    const parts = record.split(";").map((part) => part.trim());
    const separator = parts[0].indexOf("=");
    const name = separator < 0 ? parts[0] : parts[0].slice(0, separator);
    const attributes: Record<string, string | true> = {};
    for (const part of parts.slice(1)) {
      const index = part.indexOf("=");
      const key = (index < 0 ? part : part.slice(0, index)).toLocaleLowerCase("en-US");
      attributes[key] = index < 0 ? true : part.slice(index + 1);
    }
    return { name, attributes };
  });
}

export function evaluateHttpAssertion(
  assertion: DeclarativeApiAssertion,
  response: TestResponseRecord
): AssertionResult | undefined {
  const config = assertion.config as Record<string, unknown>;
  const status = response.status;
  if (assertion.kind.startsWith("status-") &&
      (!Number.isInteger(status) || status < 100 || status > 599)) {
    return makeAssertionResult(assertion, false, status, "Response status is not a valid HTTP status", config);
  }
  switch (assertion.kind) {
    case "status-equals": return makeAssertionResult(assertion, status === config.status, status,
      status === config.status ? `Status is ${status}` : `Expected status ${String(config.status)}, received ${status}`, config.status);
    case "status-in": {
      const statuses = config.statuses as number[];
      const passed = statuses.includes(status);
      return makeAssertionResult(assertion, passed, status, passed ? `Status ${status} is allowed` : `Status ${status} is not allowed`, statuses);
    }
    case "status-class": {
      const actual = Math.floor(status / 100);
      const passed = actual === config.class;
      return makeAssertionResult(assertion, passed, actual, passed ? `Status is ${actual}xx` : `Status is ${actual}xx, expected ${String(config.class)}xx`, config.class);
    }
    case "status-between": {
      const passed = status >= (config.min as number) && status <= (config.max as number);
      return makeAssertionResult(assertion, passed, status, passed ? "Status is within range" : "Status is outside the inclusive range", config);
    }
    case "status-not": {
      const passed = !(config.statuses as number[]).includes(status);
      return makeAssertionResult(assertion, passed, status, passed ? `Status ${status} is excluded from the denied set` : `Status ${status} is denied`, config.statuses);
    }
    case "response-time-under": {
      if (!Number.isFinite(response.durationMs) || response.durationMs < 0) {
        return makeAssertionResult(assertion, false, response.durationMs,
          "Response duration is not a non-negative finite number", config.maxMs);
      }
      const passed = response.durationMs < (config.maxMs as number);
      return makeAssertionResult(assertion, passed, response.durationMs, passed ? `Response completed in ${response.durationMs} ms` : `Response took ${response.durationMs} ms; expected under ${String(config.maxMs)} ms`, config.maxMs);
    }
    case "header-exists":
    case "header-missing":
    case "header-equals":
    case "header-contains":
    case "header-regex": {
      const name = config.name as string;
      const header = headerValue(response.headers, name);
      if (assertion.kind === "header-missing") return makeAssertionResult(assertion, !header.found, header.value, header.found ? `Header ${name} is present` : `Header ${name} is absent`, name);
      if (!header.found) return makeAssertionResult(assertion, false, undefined, `Header ${name} is not present`, config);
      if (assertion.kind === "header-exists") return makeAssertionResult(assertion, true, header.value, `Header ${name} is present`, name);
      if (assertion.kind === "header-equals") {
        const passed = header.value === config.value;
        return makeAssertionResult(assertion, passed, header.value, passed ? `Header ${name} matches` : `Header ${name} did not match`, config.value);
      }
      if (assertion.kind === "header-contains") {
        const normalize = (value: string) => config.caseSensitive === false ? value.toLocaleLowerCase("en-US") : value;
        const passed = normalize(header.value ?? "").includes(normalize(config.value as string));
        return makeAssertionResult(assertion, passed, header.value, passed ? `Header ${name} contains the value` : `Header ${name} does not contain the value`, config.value);
      }
      const regex = compileSafeRegex(config.pattern as string, (config.flags as string | undefined) ?? "");
      const tooLarge = (header.value?.length ?? 0) > MAX_REGEX_INPUT_LENGTH;
      const passed = !tooLarge && regex?.test(header.value ?? "") === true;
      return makeAssertionResult(assertion, passed, header.value, tooLarge ? "Header value exceeds the safe regex input limit" : passed ? `Header ${name} matches the pattern` : `Header ${name} does not match the pattern`, config.pattern);
    }
    case "content-type": {
      const header = headerValue(response.headers, "content-type");
      const actual = header.value?.split(";", 1)[0].trim().toLocaleLowerCase("en-US");
      const expected = (config.mediaType as string).toLocaleLowerCase("en-US");
      const passed = actual === expected;
      return makeAssertionResult(assertion, passed, actual, !header.found ? "Content-Type header is not present" : passed ? `Content type is ${actual}` : `Content type is ${String(actual)}, expected ${expected}`, expected);
    }
    case "cookie-exists":
    case "cookie-attribute": {
      const cookies = parseCookies(headerValue(response.headers, "set-cookie").value);
      if (!cookies) return makeAssertionResult(assertion, false, undefined, "Set-Cookie evidence is missing or redacted", config);
      const cookie = cookies.find((item) => item.name === config.name);
      if (!cookie) return makeAssertionResult(assertion, false, undefined, `Cookie ${String(config.name)} is not present`, config);
      if (assertion.kind === "cookie-exists") return makeAssertionResult(assertion, true, config.name, `Cookie ${String(config.name)} is present`, config.name);
      const attribute = config.attribute as string;
      const actual = cookie.attributes[attribute];
      const passed = config.value === undefined ? actual !== undefined :
        typeof config.value === "boolean" ? (actual !== undefined) === config.value :
          typeof actual === "string" && typeof config.value === "string" &&
            actual.toLocaleLowerCase("en-US") === config.value.toLocaleLowerCase("en-US");
      return makeAssertionResult(assertion, passed, actual, passed ? `Cookie ${cookie.name} has the expected ${attribute} attribute` : `Cookie ${cookie.name} ${attribute} attribute did not match`, config.value);
    }
    case "payload-size": {
      const bytes = response.bodyBytes;
      if (bytes === undefined || !Number.isSafeInteger(bytes) || bytes < 0) {
        return makeAssertionResult(assertion, false, bytes, "Exact payload size evidence is unavailable or invalid", config);
      }
      const passed = config.operator === "between"
        ? bytes >= (config.min as number) && bytes <= (config.max as number)
        : config.operator === "lt" ? bytes < (config.value as number)
          : config.operator === "lte" ? bytes <= (config.value as number)
            : config.operator === "gt" ? bytes > (config.value as number)
              : bytes >= (config.value as number);
      return makeAssertionResult(assertion, passed, bytes, passed ? `Payload size is ${bytes} bytes` : `Payload size ${bytes} bytes does not meet the threshold`, config);
    }
    default: return undefined;
  }
}
