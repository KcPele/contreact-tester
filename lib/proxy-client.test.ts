import { describe, expect, it } from "vitest";
import { utf8BodyBytes } from "./proxy-client";

describe("proxy response byte evidence", () => {
  it("measures the exact UTF-8 payload represented by bodyText", () => {
    expect(utf8BodyBytes("hello")).toBe(5);
    expect(utf8BodyBytes("😀")).toBe(4);
    expect(utf8BodyBytes('{"name":"é"}')).toBe(13);
  });
});
