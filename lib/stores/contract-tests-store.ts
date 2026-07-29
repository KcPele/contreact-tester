import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  contractTestCaseSchema,
  contractTestSuiteSchema,
} from "@/lib/testing/contract-schema";
import type {
  ContractTestCase,
  ContractTestSuite,
} from "@/lib/testing/contract-types";
import { moveOrderedId } from "@/lib/testing/ordered-ids";
import { safeJSONStorage } from "./safe-storage";

export type NewContractTestCase = Omit<
  ContractTestCase,
  "id" | "createdAt" | "updatedAt"
>;
export type ContractTestCasePatch = Partial<
  Omit<ContractTestCase, "id" | "contractId" | "createdAt">
>;
export type NewContractTestSuite = Omit<
  ContractTestSuite,
  "id" | "createdAt" | "updatedAt"
>;

type AddResult = { ok: true; id: string } | { ok: false; error: string };

type ContractTestsState = {
  testCases: ContractTestCase[];
  suites: ContractTestSuite[];
  addTestCase: (testCase: NewContractTestCase) => AddResult;
  updateTestCase: (id: string, patch: ContractTestCasePatch) => void;
  duplicateTestCase: (id: string) => string | null;
  removeTestCase: (id: string) => void;
  toggleTestCase: (id: string, enabled?: boolean) => void;
  addSuite: (suite: NewContractTestSuite) => AddResult;
  removeSuite: (id: string) => void;
  addCaseToSuite: (suiteId: string, testCaseId: string) => void;
  removeCaseFromSuite: (suiteId: string, testCaseId: string) => void;
  moveSuiteCase: (suiteId: string, testCaseId: string, toIndex: number) => void;
};

function now(): string {
  return new Date().toISOString();
}

function withoutCaseReference(
  suites: ContractTestSuite[],
  testCaseId: string
): ContractTestSuite[] {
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

export const useContractTestsStore = create<ContractTestsState>()(
  persist(
    (set, get) => ({
      testCases: [],
      suites: [],

      addTestCase: (testCase) => {
        const candidate: ContractTestCase = {
          ...testCase,
          id: crypto.randomUUID(),
          createdAt: now(),
          updatedAt: now(),
        };
        const parsed = contractTestCaseSchema.safeParse(candidate);
        if (!parsed.success) {
          return {
            ok: false,
            error: parsed.error.issues
              .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
              .join("; "),
          };
        }
        set((state) => ({ testCases: [...state.testCases, candidate] }));
        return { ok: true, id: candidate.id };
      },

      updateTestCase: (id, patch) =>
        set((state) => ({
          testCases: state.testCases.map((testCase) =>
            testCase.id === id
              ? { ...testCase, ...patch, updatedAt: now() }
              : testCase
          ),
        })),

      duplicateTestCase: (id) => {
        const source = get().testCases.find((testCase) => testCase.id === id);
        if (!source) return null;
        const copy: ContractTestCase = {
          ...source,
          id: crypto.randomUUID(),
          name: `${source.name} (copy)`,
          assertions: source.assertions.map((assertion) => ({
            ...assertion,
            id: crypto.randomUUID(),
          })),
          createdAt: now(),
          updatedAt: now(),
        };
        set((state) => ({ testCases: [...state.testCases, copy] }));
        return copy.id;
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

      addSuite: (suite) => {
        const candidate: ContractTestSuite = {
          ...suite,
          id: crypto.randomUUID(),
          createdAt: now(),
          updatedAt: now(),
        };
        const parsed = contractTestSuiteSchema.safeParse(candidate);
        if (!parsed.success) {
          return {
            ok: false,
            error: parsed.error.issues
              .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
              .join("; "),
          };
        }
        set((state) => ({ suites: [...state.suites, candidate] }));
        return { ok: true, id: candidate.id };
      },

      removeSuite: (id) =>
        set((state) => ({
          suites: state.suites.filter((suite) => suite.id !== id),
        })),

      addCaseToSuite: (suiteId, testCaseId) =>
        set((state) => ({
          suites: state.suites.map((suite) =>
            suite.id === suiteId && !suite.testCaseIds.includes(testCaseId)
              ? {
                  ...suite,
                  testCaseIds: [...suite.testCaseIds, testCaseId],
                  updatedAt: now(),
                }
              : suite
          ),
        })),

      removeCaseFromSuite: (suiteId, testCaseId) =>
        set((state) => ({
          suites: state.suites.map((suite) =>
            suite.id === suiteId
              ? {
                  ...suite,
                  testCaseIds: suite.testCaseIds.filter(
                    (id) => id !== testCaseId
                  ),
                  updatedAt: now(),
                }
              : suite
          ),
        })),

      moveSuiteCase: (suiteId, testCaseId, toIndex) =>
        set((state) => ({
          suites: state.suites.map((suite) =>
            suite.id === suiteId
              ? {
                  ...suite,
                  testCaseIds: moveOrderedId(
                    suite.testCaseIds,
                    testCaseId,
                    toIndex
                  ),
                  updatedAt: now(),
                }
              : suite
          ),
        })),
    }),
    { name: "ct-contract-tests", storage: safeJSONStorage() }
  )
);
