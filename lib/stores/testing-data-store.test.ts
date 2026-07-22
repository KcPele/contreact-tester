import { beforeEach, describe, expect, test, vi } from "vitest";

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

import { useTestingDataStore } from "./testing-data-store";

describe("useTestingDataStore", () => {
  beforeEach(() => {
    storage.clear();
    useTestingDataStore.setState({
      environments: [],
      activeEnvironmentIds: {},
      dataTables: [],
    });
  });

  test("keeps active environments backend-scoped and cleans selection on delete", () => {
    const store = useTestingDataStore.getState();
    const localId = store.addEnvironment({
      backendId: "backend-one",
      name: "Local",
      variables: [],
      secretReferences: [],
    });
    const stagingId = useTestingDataStore.getState().addEnvironment({
      backendId: "backend-one",
      name: "Staging",
      variables: [],
      secretReferences: [],
    });
    expect(localId).toBeTruthy();
    expect(stagingId).toBeTruthy();
    if (!localId || !stagingId) return;

    useTestingDataStore.getState().setActiveEnvironment("backend-one", stagingId);
    useTestingDataStore.getState().setActiveEnvironment("backend-two", localId);
    expect(useTestingDataStore.getState().activeEnvironmentIds).toEqual({
      "backend-one": stagingId,
    });

    useTestingDataStore.getState().removeEnvironment(stagingId);
    expect(useTestingDataStore.getState().activeEnvironmentIds).toEqual({
      "backend-one": localId,
    });
  });

  test("validates environment definitions and never accepts embedded secret values", () => {
    const result = useTestingDataStore.getState().addEnvironment({
      backendId: "backend-one",
      name: "Production",
      variables: [{ id: "public", name: "host", value: "https://example.com" }],
      secretReferences: [{
        id: "secret",
        name: "apiKey",
        source: "runtime",
        reference: "vault/prod/key",
      }],
    });
    expect(result).toBeTruthy();
    expect(JSON.stringify(useTestingDataStore.getState().environments)).not.toContain("rawValue");

    expect(useTestingDataStore.getState().addEnvironment({
      backendId: "backend-one",
      name: "Invalid",
      variables: [
        { id: "one", name: "same", value: "a" },
        { id: "two", name: "same", value: "b" },
      ],
      secretReferences: [],
    })).toBeNull();
  });

  test("imports data rows deterministically and supports row toggles and cleanup", () => {
    const tableId = useTestingDataStore.getState().addDataTable({
      backendId: "backend-one",
      name: "Users",
      columns: ["user"],
      rows: [],
    });
    expect(tableId).toBeTruthy();
    if (!tableId) return;

    const first = useTestingDataStore.getState().importDataTableCsv(
      tableId,
      "user,role\nada,admin\ngrace,reader"
    );
    const ids = useTestingDataStore.getState().dataTables[0].rows.map((row) => row.id);
    const second = useTestingDataStore.getState().importDataTableCsv(
      tableId,
      "user,role\nada,admin\ngrace,reader"
    );
    expect(first.ok && second.ok).toBe(true);
    expect(useTestingDataStore.getState().dataTables[0].rows.map((row) => row.id)).toEqual(ids);

    useTestingDataStore.getState().toggleDataRow(tableId, ids[0], false);
    expect(useTestingDataStore.getState().dataTables[0].rows[0].enabled).toBe(false);
    useTestingDataStore.getState().removeDataTable(tableId);
    expect(useTestingDataStore.getState().dataTables).toEqual([]);
  });

  test("rejects rows whose values do not match the declared columns", () => {
    expect(useTestingDataStore.getState().addDataTable({
      backendId: "backend-one",
      name: "Invalid rows",
      columns: ["user"],
      rows: [{ id: "row-one", enabled: true, values: { extra: "Ada" } }],
    })).toBeNull();
  });

  test("defensively hydrates valid records and drops malformed or stale selections", async () => {
    const timestamp = "2026-01-01T00:00:00.000Z";
    storage.setItem("ct-testing-data", JSON.stringify({
      state: {
        environments: [
          { id: "env-one", backendId: "backend-one", name: "Local", variables: [], secretReferences: [], createdAt: timestamp, updatedAt: timestamp },
          { id: "env-one", backendId: "backend-two", name: "Duplicate", variables: [], secretReferences: [], createdAt: timestamp, updatedAt: timestamp },
          { id: "env-two", backendId: "backend-two", name: "Staging", variables: [], secretReferences: [], createdAt: timestamp, updatedAt: timestamp },
          { id: "bad", name: "Broken" },
        ],
        activeEnvironmentIds: { "backend-one": "env-one", "backend-two": "env-one", stale: "missing" },
        dataTables: [{ id: "bad-table" }],
      },
      version: 1,
    }));

    await useTestingDataStore.persist.rehydrate();
    expect(useTestingDataStore.getState().environments.map((item) => item.id)).toEqual(["env-one", "env-two"]);
    expect(useTestingDataStore.getState().activeEnvironmentIds).toEqual({
      "backend-one": "env-one",
      "backend-two": "env-two",
    });
    expect(useTestingDataStore.getState().dataTables).toEqual([]);
  });
});
