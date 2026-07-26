import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ApiAssertion, ApiTestCase } from "@/lib/testing/types";
import { useAuthStore } from "./auth-store";
import { useEndpointsStore } from "./endpoints-store";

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

const generatedCase: ApiTestCase<ApiAssertion> = {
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
    useAuthStore.setState({ defaultProfileId: "backend-one" });
    useEndpointsStore.setState({
      endpoints: [
        {
          id: "endpoint-one",
          backendId: "backend-one",
          name: "Endpoint one",
          method: "GET",
          url: "/one",
          body: "",
        },
        {
          id: "endpoint-two",
          backendId: "backend-two",
          name: "Endpoint two",
          method: "GET",
          url: "/two",
          body: "",
        },
      ],
    });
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
    const storedAssertion = useApiTestsStore.getState().testCases
      .find((item) => item.id === "generated-one")?.assertions[0];
    expect(storedAssertion && "expected" in storedAssertion ? storedAssertion.expected : undefined)
      .toBe(201);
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
    expect(useApiTestsStore.getState().suites[1].testCaseIds).toEqual([
      generatedCase.id,
    ]);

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

  test("sanitizes suite references and prevents duplicate or missing cases", () => {
    const secondCase = {
      ...generatedCase,
      id: "generated-two",
      name: "Response time",
    };
    const store = useApiTestsStore.getState();
    const foreignCase = { ...generatedCase, id: "foreign", endpointId: "endpoint-two" };
    store.upsertGeneratedCases("endpoint-one", [generatedCase, secondCase]);
    store.upsertGeneratedCases("endpoint-two", [foreignCase]);
    const suiteId = store.addSuite({
      backendId: "backend-one",
      name: "Ordered suite",
      testCaseIds: [generatedCase.id, "missing", generatedCase.id, foreignCase.id],
      stopOnFailure: false,
    });

    expect(useApiTestsStore.getState().suites[0].testCaseIds).toEqual([
      generatedCase.id,
    ]);

    useApiTestsStore.getState().updateSuite(suiteId, {
      testCaseIds: [secondCase.id, "missing", secondCase.id],
    });
    expect(useApiTestsStore.getState().suites[0].testCaseIds).toEqual([
      secondCase.id,
    ]);

    useApiTestsStore.getState().addCaseToSuite(suiteId, generatedCase.id);
    useApiTestsStore.getState().addCaseToSuite(suiteId, secondCase.id);
    useApiTestsStore.getState().addCaseToSuite(suiteId, secondCase.id);
    useApiTestsStore.getState().addCaseToSuite(suiteId, "missing");
    expect(useApiTestsStore.getState().suites[0].testCaseIds).toEqual([
      secondCase.id,
      generatedCase.id,
    ]);
  });

  test("reorders suite cases deterministically and toggles stop-on-failure", () => {
    const cases = ["one", "two", "three"].map((id) => ({
      ...generatedCase,
      id,
      name: id,
    }));
    const store = useApiTestsStore.getState();
    store.upsertGeneratedCases("endpoint-one", cases);
    const suiteId = store.addSuite({
      backendId: "backend-one",
      name: "Ordered suite",
      testCaseIds: cases.map((testCase) => testCase.id),
      stopOnFailure: false,
    });

    useApiTestsStore.getState().moveSuiteCase(suiteId, "three", 0);
    expect(useApiTestsStore.getState().suites[0].testCaseIds).toEqual([
      "three",
      "one",
      "two",
    ]);
    useApiTestsStore.getState().moveSuiteCase(suiteId, "three", 99);
    useApiTestsStore.getState().toggleSuiteStopOnFailure(suiteId, true);

    expect(useApiTestsStore.getState().suites[0]).toMatchObject({
      testCaseIds: ["one", "two", "three"],
      stopOnFailure: true,
    });
  });

  test("removes cases from suites explicitly and when definitions disappear", () => {
    const secondCase = { ...generatedCase, id: "generated-two" };
    const store = useApiTestsStore.getState();
    store.upsertGeneratedCases("endpoint-one", [generatedCase, secondCase]);
    const suiteId = store.addSuite({
      backendId: "backend-one",
      name: "Cleanup suite",
      testCaseIds: [generatedCase.id, secondCase.id],
      stopOnFailure: false,
    });

    useApiTestsStore.getState().removeCaseFromSuite(suiteId, generatedCase.id);
    expect(useApiTestsStore.getState().suites[0].testCaseIds).toEqual([secondCase.id]);

    useApiTestsStore.getState().replaceEndpointCases("endpoint-one", []);
    expect(useApiTestsStore.getState().suites[0].testCaseIds).toEqual([]);
  });

  test("bulk-enables and disables only existing selected cases", () => {
    const secondCase = { ...generatedCase, id: "generated-two" };
    const store = useApiTestsStore.getState();
    store.upsertGeneratedCases("endpoint-one", [generatedCase, secondCase]);

    store.setTestCasesEnabled([generatedCase.id, generatedCase.id, "missing"], false);
    expect(useApiTestsStore.getState().testCases.map((testCase) => testCase.enabled))
      .toEqual([false, true]);
  });

  test("normalizes duplicate, missing, and cross-backend references on hydration", async () => {
    storage.setItem("ct-api-tests", JSON.stringify({
      state: {
        testCases: [
          generatedCase,
          { ...generatedCase, id: "foreign", endpointId: "endpoint-two" },
        ],
        suites: [{
          id: "persisted-suite",
          backendId: "backend-one",
          name: "Persisted",
          testCaseIds: [generatedCase.id, "missing", generatedCase.id, "foreign"],
          stopOnFailure: false,
          createdAt: new Date(0).toISOString(),
          updatedAt: new Date(0).toISOString(),
        }],
      },
      version: 0,
    }));

    await useApiTestsStore.persist.rehydrate();
    expect(useApiTestsStore.getState().suites[0].testCaseIds).toEqual([
      generatedCase.id,
    ]);
  });

  test("preserves known suite cases when endpoints have not hydrated yet", async () => {
    useEndpointsStore.setState({ endpoints: [] });
    storage.setItem("ct-api-tests", JSON.stringify({
      state: {
        testCases: [generatedCase],
        suites: [{
          id: "persisted-suite",
          backendId: "backend-one",
          name: "Persisted",
          testCaseIds: [generatedCase.id, "missing", generatedCase.id],
          stopOnFailure: false,
          createdAt: new Date(0).toISOString(),
          updatedAt: new Date(0).toISOString(),
        }],
      },
      version: 0,
    }));

    await useApiTestsStore.persist.rehydrate();
    expect(useApiTestsStore.getState().suites[0].testCaseIds).toEqual([
      generatedCase.id,
    ]);
  });
});
