import { describe, expect, it } from "vitest";
import { parseCustomTargets } from "./build-targets";

describe("parseCustomTargets", () => {
  it("parses methods, defaults to GET and reports invalid lines", () => {
    const result = parseCustomTargets("GET https://a.dev/x\nhttps://a.dev/y\n# comment\npost https://a.dev/z\nftp://nope\nnot a url");
    expect(result.targets.map((target) => `${target.method} ${target.url}`)).toEqual([
      "GET https://a.dev/x",
      "GET https://a.dev/y",
      "POST https://a.dev/z",
    ]);
    expect(result.invalid).toEqual(["ftp://nope", "not a url"]);
  });
});
