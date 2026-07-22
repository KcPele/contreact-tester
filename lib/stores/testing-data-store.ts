import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  apiTestDataTableSchema,
  apiTestEnvironmentSchema,
  sanitizeTestingDataPersisted,
} from "@/lib/testing/data-definitions-schema";
import { parseDataTableCsv, type CsvParseResult } from "@/lib/testing/data-table-csv";
import type {
  ApiTestDataRow,
  ApiTestDataTable,
  ApiTestEnvironment,
} from "@/lib/testing/types";
import { safeJSONStorage } from "./safe-storage";

export type NewTestEnvironment = Omit<ApiTestEnvironment, "id" | "createdAt" | "updatedAt">;
export type TestEnvironmentPatch = Partial<Omit<ApiTestEnvironment, "id" | "backendId" | "createdAt">>;
export type NewTestDataTable = Omit<ApiTestDataTable, "id" | "createdAt" | "updatedAt">;
export type TestDataTablePatch = Partial<Omit<ApiTestDataTable, "id" | "backendId" | "createdAt">>;

export type TestingDataState = {
  environments: ApiTestEnvironment[];
  activeEnvironmentIds: Record<string, string>;
  dataTables: ApiTestDataTable[];
  addEnvironment: (input: NewTestEnvironment) => string | null;
  updateEnvironment: (id: string, patch: TestEnvironmentPatch) => boolean;
  duplicateEnvironment: (id: string) => string | null;
  removeEnvironment: (id: string) => void;
  setActiveEnvironment: (backendId: string, environmentId: string) => void;
  addDataTable: (input: NewTestDataTable) => string | null;
  updateDataTable: (id: string, patch: TestDataTablePatch) => boolean;
  duplicateDataTable: (id: string) => string | null;
  removeDataTable: (id: string) => void;
  addDataRow: (tableId: string, values?: Record<string, string>) => string | null;
  updateDataRow: (tableId: string, rowId: string, values: Record<string, string>) => void;
  toggleDataRow: (tableId: string, rowId: string, enabled?: boolean) => void;
  removeDataRow: (tableId: string, rowId: string) => void;
  importDataTableCsv: (tableId: string, csv: string) => CsvParseResult;
};

function now(): string {
  return new Date().toISOString();
}

function patchTable(
  tables: ApiTestDataTable[],
  id: string,
  update: (table: ApiTestDataTable) => ApiTestDataTable
): ApiTestDataTable[] {
  return tables.map((table) => table.id === id ? update(table) : table);
}

function nextActiveEnvironmentIds(
  environments: ApiTestEnvironment[],
  current: Record<string, string>
): Record<string, string> {
  const byId = new Map(environments.map((item) => [item.id, item]));
  const backendIds = new Set(environments.map((item) => item.backendId));
  return Object.fromEntries([...backendIds].flatMap((backendId) => {
    const active = byId.get(current[backendId]);
    const fallback = environments.find((item) => item.backendId === backendId);
    const selected = active?.backendId === backendId ? active : fallback;
    return selected ? [[backendId, selected.id]] : [];
  }));
}

export const useTestingDataStore = create<TestingDataState>()(
  persist(
    (set, get) => ({
      environments: [],
      activeEnvironmentIds: {},
      dataTables: [],
      addEnvironment: (input) => {
        const timestamp = now();
        const parsed = apiTestEnvironmentSchema.safeParse({
          ...input,
          id: crypto.randomUUID(),
          createdAt: timestamp,
          updatedAt: timestamp,
        });
        if (!parsed.success) return null;
        set((state) => {
          const environments = [...state.environments, parsed.data];
          return {
            environments,
            activeEnvironmentIds: nextActiveEnvironmentIds(
              environments,
              state.activeEnvironmentIds
            ),
          };
        });
        return parsed.data.id;
      },
      updateEnvironment: (id, patch) => {
        const source = get().environments.find((item) => item.id === id);
        if (!source) return false;
        const parsed = apiTestEnvironmentSchema.safeParse({
          ...source,
          ...patch,
          id,
          backendId: source.backendId,
          createdAt: source.createdAt,
          updatedAt: now(),
        });
        if (!parsed.success) return false;
        set((state) => ({
          environments: state.environments.map((item) => item.id === id ? parsed.data : item),
        }));
        return true;
      },
      duplicateEnvironment: (id) => {
        const source = get().environments.find((item) => item.id === id);
        if (!source) return null;
        return get().addEnvironment({
          backendId: source.backendId,
          name: `${source.name} copy`,
          variables: source.variables.map((item) => ({ ...item, id: crypto.randomUUID() })),
          secretReferences: source.secretReferences.map((item) => ({ ...item, id: crypto.randomUUID() })),
        });
      },
      removeEnvironment: (id) => set((state) => {
        const environments = state.environments.filter((item) => item.id !== id);
        return {
          environments,
          activeEnvironmentIds: nextActiveEnvironmentIds(
            environments,
            state.activeEnvironmentIds
          ),
        };
      }),
      setActiveEnvironment: (backendId, environmentId) => set((state) => {
        const valid = state.environments.some(
          (item) => item.id === environmentId && item.backendId === backendId
        );
        return valid
          ? { activeEnvironmentIds: { ...state.activeEnvironmentIds, [backendId]: environmentId } }
          : {};
      }),
      addDataTable: (input) => {
        const timestamp = now();
        const parsed = apiTestDataTableSchema.safeParse({
          ...input,
          id: crypto.randomUUID(),
          createdAt: timestamp,
          updatedAt: timestamp,
        });
        if (!parsed.success) return null;
        set((state) => ({ dataTables: [...state.dataTables, parsed.data] }));
        return parsed.data.id;
      },
      updateDataTable: (id, patch) => {
        const source = get().dataTables.find((item) => item.id === id);
        if (!source) return false;
        const parsed = apiTestDataTableSchema.safeParse({
          ...source,
          ...patch,
          id,
          backendId: source.backendId,
          createdAt: source.createdAt,
          updatedAt: now(),
        });
        if (!parsed.success) return false;
        set((state) => ({
          dataTables: state.dataTables.map((item) => item.id === id ? parsed.data : item),
        }));
        return true;
      },
      duplicateDataTable: (id) => {
        const source = get().dataTables.find((item) => item.id === id);
        if (!source) return null;
        return get().addDataTable({
          backendId: source.backendId,
          name: `${source.name} copy`,
          columns: [...source.columns],
          rows: source.rows.map((row) => ({ ...row, id: crypto.randomUUID(), values: { ...row.values } })),
        });
      },
      removeDataTable: (id) => set((state) => ({
        dataTables: state.dataTables.filter((item) => item.id !== id),
      })),
      addDataRow: (tableId, values = {}) => {
        const table = get().dataTables.find((item) => item.id === tableId);
        if (!table) return null;
        const row: ApiTestDataRow = {
          id: crypto.randomUUID(),
          enabled: true,
          values: Object.fromEntries(table.columns.map((column) => [column, values[column] ?? ""])),
        };
        set((state) => ({
          dataTables: patchTable(state.dataTables, tableId, (item) => ({
            ...item,
            rows: [...item.rows, row],
            updatedAt: now(),
          })),
        }));
        return row.id;
      },
      updateDataRow: (tableId, rowId, values) => set((state) => ({
        dataTables: patchTable(state.dataTables, tableId, (table) => ({
          ...table,
          rows: table.rows.map((row) => row.id === rowId
            ? { ...row, values: Object.fromEntries(table.columns.map((column) => [column, values[column] ?? ""])) }
            : row),
          updatedAt: now(),
        })),
      })),
      toggleDataRow: (tableId, rowId, enabled) => set((state) => ({
        dataTables: patchTable(state.dataTables, tableId, (table) => ({
          ...table,
          rows: table.rows.map((row) => row.id === rowId
            ? { ...row, enabled: enabled ?? !row.enabled }
            : row),
          updatedAt: now(),
        })),
      })),
      removeDataRow: (tableId, rowId) => set((state) => ({
        dataTables: patchTable(state.dataTables, tableId, (table) => ({
          ...table,
          rows: table.rows.filter((row) => row.id !== rowId),
          updatedAt: now(),
        })),
      })),
      importDataTableCsv: (tableId, csv) => {
        const parsed = parseDataTableCsv(csv, tableId);
        if (!parsed.ok) return parsed;
        const updated = get().updateDataTable(tableId, parsed.value);
        return updated ? parsed : { ok: false, errors: ["The data table no longer exists"] };
      },
    }),
    {
      name: "ct-testing-data",
      version: 1,
      storage: safeJSONStorage(),
      partialize: (state) => ({
        environments: state.environments,
        activeEnvironmentIds: state.activeEnvironmentIds,
        dataTables: state.dataTables,
      }),
      migrate: (persisted) => sanitizeTestingDataPersisted(persisted),
      merge: (persisted, current) => ({
        ...current,
        ...sanitizeTestingDataPersisted(persisted),
      }),
    }
  )
);
