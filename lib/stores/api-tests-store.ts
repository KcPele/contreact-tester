import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ApiTestCase, ApiTestSuite } from "@/lib/testing/types";
import { moveOrderedId } from "@/lib/testing/ordered-ids";
import { useAuthStore } from "./auth-store";
import { useEndpointsStore } from "./endpoints-store";
import { safeJSONStorage } from "./safe-storage";

export type NewApiTestCase = Omit<ApiTestCase, "id" | "createdAt" | "updatedAt">;
export type TestCasePatch = Partial<Omit<ApiTestCase, "id" | "createdAt">>;
export type NewApiTestSuite = Omit<ApiTestSuite, "id" | "createdAt" | "updatedAt">;
export type TestSuitePatch = Partial<Omit<ApiTestSuite, "id" | "backendId" | "createdAt">>;

type ApiTestsState = {
  testCases: ApiTestCase[];
  suites: ApiTestSuite[];
  addTestCase: (testCase: NewApiTestCase) => string;
  updateTestCase: (id: string, patch: TestCasePatch) => void;
  duplicateTestCase: (id: string) => string | null;
  removeTestCase: (id: string) => void;
  toggleTestCase: (id: string, enabled?: boolean) => void;
  setTestCasesEnabled: (ids: string[], enabled: boolean) => void;
  replaceEndpointCases: (endpointId: string, testCases: ApiTestCase[]) => void;
  upsertGeneratedCases: (endpointId: string, testCases: ApiTestCase[]) => void;
  addSuite: (suite: NewApiTestSuite) => string;
  updateSuite: (id: string, patch: TestSuitePatch) => void;
  duplicateSuite: (id: string) => string | null;
  removeSuite: (id: string) => void;
  addCaseToSuite: (suiteId: string, testCaseId: string) => void;
  removeCaseFromSuite: (suiteId: string, testCaseId: string) => void;
  moveSuiteCase: (suiteId: string, testCaseId: string, toIndex: number) => void;
  toggleSuiteStopOnFailure: (suiteId: string, enabled?: boolean) => void;
};

function now(): string {
  return new Date().toISOString();
}

function cloneAssertions(assertions: ApiTestCase["assertions"]): ApiTestCase["assertions"] {
  return assertions.map((assertion) => ({
    ...assertion,
    id: crypto.randomUUID(),
  }));
}

function withoutCaseReference(suites: ApiTestSuite[], testCaseId: string): ApiTestSuite[] {
  const updatedAt = now();
  return suites.map((suite) =>
    suite.testCaseIds.includes(testCaseId)
      ? {
          ...suite,
          testCaseIds: suite.testCaseIds.filter((id) => id !== testCaseId),
          updatedAt,
        }
      : suite
  );
}

function validUniqueCaseIds(
  ids: string[],
  testCases: ApiTestCase[],
  backendId: string
): string[] {
  const defaultProfileId = useAuthStore.getState().defaultProfileId;
  const endpointIds = new Set(
    useEndpointsStore.getState().endpoints
      .filter((endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId)
      .map((endpoint) => endpoint.id)
  );
  const validIds = new Set(
    testCases
      .filter((testCase) => endpointIds.has(testCase.endpointId))
      .map((testCase) => testCase.id)
  );
  const seen = new Set<string>();
  return ids.filter((id) => {
    if (!validIds.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function persistedCaseIds(
  ids: string[],
  testCases: ApiTestCase[],
  backendId: string
): string[] {
  if (useEndpointsStore.getState().endpoints.length > 0) {
    return validUniqueCaseIds(ids, testCases, backendId);
  }
  const knownIds = new Set(testCases.map((testCase) => testCase.id));
  const seen = new Set<string>();
  return ids.filter((id) => {
    if (!knownIds.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function updateSuite(
  suites: ApiTestSuite[],
  suiteId: string,
  update: (suite: ApiTestSuite) => ApiTestSuite
): ApiTestSuite[] {
  return suites.map((suite) => suite.id === suiteId ? update(suite) : suite);
}

export const useApiTestsStore = create<ApiTestsState>()(
  persist(
    (set, get) => ({
      testCases: [],
      suites: [],
      addTestCase: (input) => {
        const id = crypto.randomUUID();
        const timestamp = now();
        set((state) => ({
          testCases: [...state.testCases, {
            ...input,
            id,
            createdAt: timestamp,
            updatedAt: timestamp,
          }],
        }));
        return id;
      },
      updateTestCase: (id, patch) =>
        set((state) => ({
          testCases: state.testCases.map((testCase) =>
            testCase.id === id
              ? { ...testCase, ...patch, id, createdAt: testCase.createdAt, updatedAt: now() }
              : testCase
          ),
        })),
      duplicateTestCase: (id) => {
        const source = get().testCases.find((testCase) => testCase.id === id);
        if (!source) return null;
        const duplicateId = crypto.randomUUID();
        const timestamp = now();
        set((state) => ({
          testCases: [...state.testCases, {
            ...source,
            id: duplicateId,
            name: `${source.name} copy`,
            assertions: cloneAssertions(source.assertions),
            source: "manual",
            createdAt: timestamp,
            updatedAt: timestamp,
          }],
        }));
        return duplicateId;
      },
      removeTestCase: (id) =>
        set((state) => ({
          testCases: state.testCases.filter((testCase) => testCase.id !== id),
          suites: withoutCaseReference(state.suites, id),
        })),
      toggleTestCase: (id, enabled) =>
        set((state) => ({
          testCases: state.testCases.map((testCase) =>
            testCase.id === id
              ? {
                  ...testCase,
                  enabled: enabled ?? !testCase.enabled,
                  updatedAt: now(),
                }
              : testCase
          ),
        })),
      setTestCasesEnabled: (ids, enabled) =>
        set((state) => {
          const selected = new Set(ids);
          const updatedAt = now();
          return {
            testCases: state.testCases.map((testCase) =>
              selected.has(testCase.id) && testCase.enabled !== enabled
                ? { ...testCase, enabled, updatedAt }
                : testCase
            ),
          };
        }),
      replaceEndpointCases: (endpointId, replacements) =>
        set((state) => {
          const replacementIds = new Set(replacements.map((testCase) => testCase.id));
          const removedIds = new Set(
            state.testCases
              .filter(
                (testCase) =>
                  testCase.endpointId === endpointId && !replacementIds.has(testCase.id)
              )
              .map((testCase) => testCase.id)
          );
          const suites = [...removedIds].reduce(withoutCaseReference, state.suites);
          return {
            testCases: [
              ...state.testCases.filter((testCase) => testCase.endpointId !== endpointId),
              ...replacements.map((testCase) => ({ ...testCase, endpointId })),
            ],
            suites,
          };
        }),
      upsertGeneratedCases: (endpointId, generated) =>
        set((state) => {
          const incoming = new Map(
            generated
              .filter((testCase) => testCase.source === "generated")
              .map((testCase) => [testCase.id, { ...testCase, endpointId }])
          );
          const next = state.testCases.map((testCase) => {
            const replacement = incoming.get(testCase.id);
            if (!replacement) return testCase;
            incoming.delete(testCase.id);
            const untouchedGenerated =
              testCase.source === "generated" &&
              testCase.createdAt === testCase.updatedAt;
            return untouchedGenerated ? replacement : testCase;
          });
          return { testCases: [...next, ...incoming.values()] };
        }),
      addSuite: (input) => {
        const id = crypto.randomUUID();
        const timestamp = now();
        set((state) => ({
          suites: [...state.suites, {
            ...input,
            testCaseIds: validUniqueCaseIds(
              input.testCaseIds,
              state.testCases,
              input.backendId
            ),
            id,
            createdAt: timestamp,
            updatedAt: timestamp,
          }],
        }));
        return id;
      },
      updateSuite: (id, patch) =>
        set((state) => ({
          suites: state.suites.map((suite) =>
            suite.id === id
              ? {
                  ...suite,
                  ...patch,
                  testCaseIds: patch.testCaseIds
                    ? validUniqueCaseIds(
                        patch.testCaseIds,
                        state.testCases,
                        suite.backendId
                      )
                    : suite.testCaseIds,
                  id,
                  backendId: suite.backendId,
                  createdAt: suite.createdAt,
                  updatedAt: now(),
                }
              : suite
          ),
        })),
      duplicateSuite: (id) => {
        const source = get().suites.find((suite) => suite.id === id);
        if (!source) return null;
        const duplicateId = crypto.randomUUID();
        const timestamp = now();
        set((state) => ({
          suites: [...state.suites, {
            ...source,
            id: duplicateId,
            name: `${source.name} copy`,
            testCaseIds: validUniqueCaseIds(
              source.testCaseIds,
              state.testCases,
              source.backendId
            ),
            createdAt: timestamp,
            updatedAt: timestamp,
          }],
        }));
        return duplicateId;
      },
      removeSuite: (id) =>
        set((state) => ({
          suites: state.suites.filter((suite) => suite.id !== id),
        })),
      addCaseToSuite: (suiteId, testCaseId) =>
        set((state) => {
          return {
            suites: updateSuite(state.suites, suiteId, (suite) =>
              suite.testCaseIds.includes(testCaseId) ||
              validUniqueCaseIds(
                [testCaseId],
                state.testCases,
                suite.backendId
              ).length === 0
                ? suite
                : {
                    ...suite,
                    testCaseIds: [...suite.testCaseIds, testCaseId],
                    updatedAt: now(),
                  }
            ),
          };
        }),
      removeCaseFromSuite: (suiteId, testCaseId) =>
        set((state) => ({
          suites: updateSuite(state.suites, suiteId, (suite) =>
            suite.testCaseIds.includes(testCaseId)
              ? {
                  ...suite,
                  testCaseIds: suite.testCaseIds.filter((id) => id !== testCaseId),
                  updatedAt: now(),
                }
              : suite
          ),
        })),
      moveSuiteCase: (suiteId, testCaseId, toIndex) =>
        set((state) => ({
          suites: updateSuite(state.suites, suiteId, (suite) => {
            const fromIndex = suite.testCaseIds.indexOf(testCaseId);
            if (fromIndex === -1 || suite.testCaseIds.length < 2) return suite;
            const testCaseIds = moveOrderedId(suite.testCaseIds, testCaseId, toIndex);
            if (testCaseIds === suite.testCaseIds) return suite;
            return { ...suite, testCaseIds, updatedAt: now() };
          }),
        })),
      toggleSuiteStopOnFailure: (suiteId, enabled) =>
        set((state) => ({
          suites: updateSuite(state.suites, suiteId, (suite) => ({
            ...suite,
            stopOnFailure: enabled ?? !suite.stopOnFailure,
            updatedAt: now(),
          })),
        })),
    }),
    {
      name: "ct-api-tests",
      storage: safeJSONStorage(),
      partialize: (state) => ({
        testCases: state.testCases,
        suites: state.suites,
      }),
      merge: (persisted, current) => {
        const saved = persisted as Partial<ApiTestsState>;
        const testCases = saved.testCases ?? [];
        const suites = (saved.suites ?? []).map((suite) => ({
          ...suite,
          testCaseIds: persistedCaseIds(
            suite.testCaseIds,
            testCases,
            suite.backendId
          ),
        }));
        return { ...current, testCases, suites };
      },
    }
  )
);
