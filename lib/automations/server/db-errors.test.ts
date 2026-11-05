import { describe, expect, it } from "vitest";
import { isMissingTable } from "./db-errors";

describe("isMissingTable", () => {
  it("finds the Postgres code on a wrapped drizzle error", () => {
    expect(isMissingTable(new Error("Failed query", { cause: { code: "42P01" } }))).toBe(true);
    expect(isMissingTable(new Error("other", { cause: { code: "23505" } }))).toBe(false);
    expect(isMissingTable(null)).toBe(false);
  });
});
