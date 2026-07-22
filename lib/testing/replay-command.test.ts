import { describe, expect, it } from "vitest";
import { createCurlCommand } from "./replay-command";

describe("createCurlCommand", () => {
  it("creates a deterministic replay command from redacted evidence", () => {
    const command = createCurlCommand({
      method: "post",
      url: "https://api.example.test/users?token=[REDACTED]",
      headers: {
        "x-trace": "trace-1",
        authorization: "[REDACTED]",
      },
      body: '{"name":"Ada"}',
    });
    expect(command).toContain("curl \\\n  --request \\\n  POST");
    expect(command.indexOf("authorization")).toBeLessThan(
      command.indexOf("x-trace")
    );
    expect(command).toContain("authorization: [REDACTED]");
    expect(command).toContain("--data-raw \\\n  '{\"name\":\"Ada\"}'");
  });

  it("shell-quotes apostrophes instead of allowing command injection", () => {
    const command = createCurlCommand({
      method: "GET",
      url: "https://example.test/a'b",
      headers: {},
    });
    expect(command).toContain("'https://example.test/a'\"'\"'b'");
  });
});
