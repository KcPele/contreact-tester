"use client";

import { useMemo, useState } from "react";
import { apiTestDataTableSchema } from "@/lib/testing/data-definitions-schema";
import { parseDataTableCsv } from "@/lib/testing/data-table-csv";
import type { ApiTestDataRow, ApiTestDataTable } from "@/lib/testing/types";
import { useTestingDataStore } from "@/lib/stores/testing-data-store";

export function useTestDataTableEditor(
  backendId: string,
  table: ApiTestDataTable | null,
  onSaved: () => void
) {
  const addTable = useTestingDataStore((state) => state.addDataTable);
  const updateTable = useTestingDataStore((state) => state.updateDataTable);
  const [name, setName] = useState(table?.name ?? "");
  const [columnsText, setColumnsText] = useState(table?.columns.join(", ") ?? "");
  const [rows, setRows] = useState<ApiTestDataRow[]>(() =>
    table?.rows.map((row) => ({ ...row, values: { ...row.values } })) ?? []
  );
  const [csv, setCsv] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [draftTableId] = useState(() => table?.id ?? crypto.randomUUID());
  const columns = useMemo(
    () => columnsText.split(",").map((item) => item.trim()).filter(Boolean),
    [columnsText]
  );

  function addRow() {
    setRows((current) => [...current, {
      id: crypto.randomUUID(),
      enabled: true,
      values: Object.fromEntries(columns.map((column) => [column, ""])),
    }]);
  }

  function updateCell(rowId: string, column: string, value: string) {
    setRows((current) => current.map((row) => row.id === rowId
      ? { ...row, values: { ...row.values, [column]: value } }
      : row));
  }

  function toggleRow(rowId: string) {
    setRows((current) => current.map((row) => row.id === rowId
      ? { ...row, enabled: !row.enabled }
      : row));
  }

  function removeRow(rowId: string) {
    setRows((current) => current.filter((row) => row.id !== rowId));
  }

  function importCsv() {
    const parsed = parseDataTableCsv(csv, draftTableId);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setColumnsText(parsed.value.columns.join(", "));
    setRows(parsed.value.rows);
    setErrors([]);
  }

  function save() {
    const timestamp = table?.createdAt ?? new Date().toISOString();
    const normalizedRows = rows.map((row) => ({
      ...row,
      values: Object.fromEntries(columns.map((column) => [column, row.values[column] ?? ""])),
    }));
    const parsed = apiTestDataTableSchema.safeParse({
      id: table?.id ?? "new-table",
      backendId,
      name,
      columns,
      rows: normalizedRows,
      createdAt: timestamp,
      updatedAt: new Date().toISOString(),
    });
    if (!parsed.success) {
      setErrors(parsed.error.issues.map((issue) => issue.message));
      return;
    }
    const saved = table
      ? updateTable(table.id, { name, columns, rows: normalizedRows })
      : addTable({ backendId, name, columns, rows: normalizedRows });
    if (!saved) {
      setErrors(["The data table could not be saved."]);
      return;
    }
    onSaved();
  }

  return {
    name,
    setName,
    columnsText,
    setColumnsText,
    columns,
    rows,
    csv,
    setCsv,
    errors,
    addRow,
    updateCell,
    toggleRow,
    removeRow,
    importCsv,
    save,
  };
}
