import { beforeEach, describe, expect, it } from "vitest";
import { selectQuarantine, useQuarantineStore } from "./quarantine-store";

beforeEach(() => {
  useQuarantineStore.setState({ byBackend: {} });
});

describe("useQuarantineStore", () => {
  it("quarantines a case with a timestamp and reason", () => {
    useQuarantineStore.getState().quarantine("b-1", {
      testCaseId: "t-1",
      reason: "intermittent timeout",
    });

    const [entry] = useQuarantineStore.getState().entriesFor("b-1");
    expect(entry).toMatchObject({ testCaseId: "t-1", reason: "intermittent timeout" });
    expect(Number.isFinite(Date.parse(entry.quarantinedAt))).toBe(true);
  });

  it("keeps the original timestamp when re-quarantining, so age stays honest", async () => {
    const store = useQuarantineStore.getState();
    store.quarantine("b-1", { testCaseId: "t-1", reason: "first" });
    const original = useQuarantineStore.getState().entriesFor("b-1")[0].quarantinedAt;

    await new Promise((resolve) => setTimeout(resolve, 2));
    useQuarantineStore.getState().quarantine("b-1", { testCaseId: "t-1", reason: "second" });

    const [entry] = useQuarantineStore.getState().entriesFor("b-1");
    expect(entry.quarantinedAt).toBe(original);
    expect(entry.reason).toBe("second");
  });

  it("does not duplicate an entry on re-quarantine", () => {
    const store = useQuarantineStore.getState();
    store.quarantine("b-1", { testCaseId: "t-1", reason: "a" });
    useQuarantineStore.getState().quarantine("b-1", { testCaseId: "t-1", reason: "b" });

    expect(useQuarantineStore.getState().entriesFor("b-1")).toHaveLength(1);
  });

  it("records a placeholder rather than an empty reason", () => {
    useQuarantineStore.getState().quarantine("b-1", { testCaseId: "t-1", reason: "   " });

    expect(useQuarantineStore.getState().entriesFor("b-1")[0].reason).toBe("No reason given");
  });

  it("releases only the named case", () => {
    const store = useQuarantineStore.getState();
    store.quarantine("b-1", { testCaseId: "t-1", reason: "a" });
    useQuarantineStore.getState().quarantine("b-1", { testCaseId: "t-2", reason: "b" });

    useQuarantineStore.getState().release("b-1", "t-1");

    expect(useQuarantineStore.getState().entriesFor("b-1").map((e) => e.testCaseId)).toEqual(["t-2"]);
  });

  it("keeps backends independent", () => {
    const store = useQuarantineStore.getState();
    store.quarantine("b-1", { testCaseId: "t-1", reason: "a" });
    useQuarantineStore.getState().quarantine("b-2", { testCaseId: "t-2", reason: "b" });

    expect(useQuarantineStore.getState().entriesFor("b-1")).toHaveLength(1);
    expect(useQuarantineStore.getState().entriesFor("b-2")).toHaveLength(1);
  });

  it("selects an empty list for an unknown backend", () => {
    expect(selectQuarantine(useQuarantineStore.getState(), "absent")).toEqual([]);
  });
});
