import { describe, expect, it } from "vitest";
import { duration, relativeTime } from "./format";

describe("format", () => {
  it("formats relative times", () => {
    const now = Date.parse("2026-11-05T12:00:00Z");
    expect(relativeTime(undefined, now)).toBe("never");
    expect(relativeTime("2026-11-05T11:59:30Z", now)).toBe("just now");
    expect(relativeTime("2026-11-05T11:00:00Z", now)).toBe("1h ago");
    expect(relativeTime("2026-11-01T12:00:00Z", now)).toBe("4d ago");
  });
  it("formats durations", () => {
    expect(duration(250)).toBe("250 ms");
    expect(duration(2500)).toBe("2.5 s");
  });
});
