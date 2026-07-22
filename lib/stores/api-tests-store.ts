import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ApiTestCase, ApiTestSuite } from "@/lib/testing/types";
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
  replaceEndpointCases: (endpointId: string, testCases: ApiTestCase[]) => void;
  upsertGeneratedCases: (endpointId: string, testCases: ApiTestCase[]) => void;
  addSuite: (suite: NewApiTestSuite) => string;
  updateSuite: (id: string, patch: TestSuitePatch) => void;
  duplicateSuite: (id: string) => string | null;
  removeSuite: (id: string) => void;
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
              ? { ...suite, ...patch, id, backendId: suite.backendId, createdAt: suite.createdAt, updatedAt: now() }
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
            testCaseIds: [...source.testCaseIds],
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
    }),
    {
      name: "ct-api-tests",
      storage: safeJSONStorage(),
      partialize: (state) => ({
        testCases: state.testCases,
        suites: state.suites,
      }),
    }
  )
);
