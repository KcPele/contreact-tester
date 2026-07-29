import { beforeEach, describe, expect, test, vi } from "vitest";
import type { NewContractTestCase } from "./contract-tests-store";

const storage = vi.hoisted(() => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
  };
});

vi.stubGlobal("localStorage", storage);

import { useContractTestsStore } from "./contract-tests-store";

function draft(overrides: Partial<NewContractTestCase> = {}): NewContractTestCase {
  return {
    contractId: "contract-1",
    name: "totalSupply is stable",
    enabled: true,
    functionSignature: "totalSupply()",
    inputs: {},
    arrayCounts: {},
    mode: "read",
    caller: { kind: "anonymous" },
    blockTag: "latest",
    assertions: [],
    source: "manual",
    ...overrides,
  };
}

describe("useContractTestsStore", () => {
  beforeEach(() => {
    storage.clear();
    useContractTestsStore.setState({ testCases: [], suites: [] });
  });

  test("adds a valid case and returns its id", () => {
    const result = useContractTestsStore.getState().addTestCase(draft());

    expect(result.ok).toBe(true);
    const cases = useContractTestsStore.getState().testCases;
    expect(cases).toHaveLength(1);
    expect(cases[0].name).toBe("totalSupply is stable");
    expect(cases[0].createdAt).toBeTruthy();
  });

  test("rejects an invalid case without storing it", () => {
    const result = useContractTestsStore
      .getState()
      .addTestCase(draft({ functionSignature: "not-a-signature" }));

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("functionSignature");
    expect(useContractTestsStore.getState().testCases).toHaveLength(0);
  });

  test("toggles and updates a case", () => {
    const added = useContractTestsStore.getState().addTestCase(draft());
    if (!added.ok) throw new Error("setup failed");

    useContractTestsStore.getState().toggleTestCase(added.id);
    expect(useContractTestsStore.getState().testCases[0].enabled).toBe(false);
    useContractTestsStore.getState().toggleTestCase(added.id, true);
    expect(useContractTestsStore.getState().testCases[0].enabled).toBe(true);

    useContractTestsStore
      .getState()
      .updateTestCase(added.id, { name: "renamed" });
    expect(useContractTestsStore.getState().testCases[0].name).toBe("renamed");
  });

  test("duplicates a case with fresh assertion ids", () => {
    const added = useContractTestsStore.getState().addTestCase(
      draft({
        assertions: [
          {
            id: "a-1",
            kind: "return-type",
            label: "is an integer",
            enabled: true,
            config: { valueType: "integer" },
          },
        ],
      })
    );
    if (!added.ok) throw new Error("setup failed");

    const copyId = useContractTestsStore.getState().duplicateTestCase(added.id);

    expect(copyId).not.toBeNull();
    const cases = useContractTestsStore.getState().testCases;
    expect(cases).toHaveLength(2);
    expect(cases[1].name).toBe("totalSupply is stable (copy)");
    expect(cases[1].assertions[0].id).not.toBe("a-1");
    expect(cases[1].assertions[0].kind).toBe("return-type");
  });

  test("removes a case and drops it from any suite", () => {
    const added = useContractTestsStore.getState().addTestCase(draft());
    if (!added.ok) throw new Error("setup failed");
    const suite = useContractTestsStore.getState().addSuite({
      contractId: "contract-1",
      name: "baseline",
      testCaseIds: [added.id],
      stopOnFailure: false,
    });
    if (!suite.ok) throw new Error("setup failed");

    useContractTestsStore.getState().removeTestCase(added.id);

    expect(useContractTestsStore.getState().testCases).toHaveLength(0);
    expect(useContractTestsStore.getState().suites[0].testCaseIds).toEqual([]);
  });

  test("orders suite membership and ignores duplicate adds", () => {
    const first = useContractTestsStore.getState().addTestCase(draft());
    const second = useContractTestsStore
      .getState()
      .addTestCase(draft({ name: "second" }));
    if (!first.ok || !second.ok) throw new Error("setup failed");
    const suite = useContractTestsStore.getState().addSuite({
      contractId: "contract-1",
      name: "baseline",
      testCaseIds: [],
      stopOnFailure: false,
    });
    if (!suite.ok) throw new Error("setup failed");

    const state = useContractTestsStore.getState();
    state.addCaseToSuite(suite.id, first.id);
    state.addCaseToSuite(suite.id, second.id);
    useContractTestsStore.getState().addCaseToSuite(suite.id, first.id);
    expect(
      useContractTestsStore.getState().suites[0].testCaseIds
    ).toEqual([first.id, second.id]);

    useContractTestsStore.getState().moveSuiteCase(suite.id, second.id, 0);
    expect(
      useContractTestsStore.getState().suites[0].testCaseIds
    ).toEqual([second.id, first.id]);
  });

  test("rejects an invalid suite", () => {
    const result = useContractTestsStore.getState().addSuite({
      contractId: "contract-1",
      name: "  ",
      testCaseIds: [],
      stopOnFailure: false,
    });

    expect(result.ok).toBe(false);
    expect(useContractTestsStore.getState().suites).toHaveLength(0);
  });
});
