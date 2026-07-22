import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ApiTestCase } from "@/lib/testing/types";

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

import { useApiTestsStore } from "./api-tests-store";

const generatedCase: ApiTestCase = {
  id: "generated-one",
  endpointId: "endpoint-one",
  name: "Happy path",
  enabled: true,
  requestVariant: "default",
  assertions: [{
    id: "assertion-one",
    kind: "status-equals",
    label: "Returns 200",
    enabled: true,
    expected: 200,
  }],
  source: "generated",
  createdAt: new Date(0).toISOString(),
  updatedAt: new Date(0).toISOString(),
};

describe("useApiTestsStore", () => {
  beforeEach(() => {
    storage.clear();
    useApiTestsStore.setState({ testCases: [], suites: [] });
  });

  test("upserts untouched generated cases without duplicates", () => {
    const store = useApiTestsStore.getState();
    store.upsertGeneratedCases("endpoint-one", [generatedCase]);
    store.upsertGeneratedCases("endpoint-one", [{
      ...generatedCase,
      assertions: [{ ...generatedCase.assertions[0], expected: 201 }],
    }]);
    store.upsertGeneratedCases("endpoint-two", [{
      ...generatedCase,
      id: "generated-two",
      endpointId: "endpoint-two",
    }]);

    expect(useApiTestsStore.getState().testCases).toHaveLength(2);
    expect(useApiTestsStore.getState().testCases.find((item) => item.id === "generated-one")
      ?.assertions[0].expected).toBe(201);
  });

  test("preserves generated cases after the user authors an edit", () => {
    const store = useApiTestsStore.getState();
    store.upsertGeneratedCases("endpoint-one", [generatedCase]);
    store.updateTestCase(generatedCase.id, { name: "My happy path" });
    store.upsertGeneratedCases("endpoint-one", [{
      ...generatedCase,
      name: "Regenerated happy path",
    }]);

    expect(useApiTestsStore.getState().testCases).toHaveLength(1);
    expect(useApiTestsStore.getState().testCases[0].name).toBe("My happy path");
  });

  test("duplicates, toggles, removes, and bulk-replaces through public actions", () => {
    useApiTestsStore.getState().upsertGeneratedCases("endpoint-one", [generatedCase]);
    const duplicateId = useApiTestsStore.getState().duplicateTestCase("generated-one");

    expect(duplicateId).toBeTruthy();
    expect(useApiTestsStore.getState().testCases).toHaveLength(2);
    expect(useApiTestsStore.getState().testCases[1]).toMatchObject({
      id: duplicateId,
      name: "Happy path copy",
      source: "manual",
    });
    expect(useApiTestsStore.getState().testCases[1].assertions[0].id)
      .not.toBe("assertion-one");

    useApiTestsStore.getState().toggleTestCase("generated-one", false);
    expect(useApiTestsStore.getState().testCases[0].enabled).toBe(false);

    useApiTestsStore.getState().replaceEndpointCases("endpoint-one", [generatedCase]);
    expect(useApiTestsStore.getState().testCases).toEqual([generatedCase]);

    useApiTestsStore.getState().removeTestCase("generated-one");
    expect(useApiTestsStore.getState().testCases).toEqual([]);
  });

  test("maintains suite references when cases and suites change", () => {
    useApiTestsStore.getState().upsertGeneratedCases("endpoint-one", [generatedCase]);
    const suiteId = useApiTestsStore.getState().addSuite({
      backendId: "backend-one",
      name: "Smoke",
      testCaseIds: [generatedCase.id],
      stopOnFailure: false,
    });
    const duplicateSuiteId = useApiTestsStore.getState().duplicateSuite(suiteId);

    expect(duplicateSuiteId).toBeTruthy();
    expect(useApiTestsStore.getState().suites).toHaveLength(2);

    useApiTestsStore.getState().replaceEndpointCases("endpoint-one", [generatedCase]);
    expect(useApiTestsStore.getState().suites.every(
      (suite) => suite.testCaseIds.includes(generatedCase.id)
    )).toBe(true);

    useApiTestsStore.getState().removeTestCase(generatedCase.id);
    expect(useApiTestsStore.getState().suites.every((suite) => suite.testCaseIds.length === 0))
      .toBe(true);

    useApiTestsStore.getState().removeSuite(suiteId);
    expect(useApiTestsStore.getState().suites).toHaveLength(1);
  });
});
