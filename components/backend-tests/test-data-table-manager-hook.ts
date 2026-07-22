"use client";

import { useState } from "react";
import { exportDataTableCsv } from "@/lib/testing/data-table-csv";
import type { ApiTestDataTable } from "@/lib/testing/types";
import { useTestingDataStore } from "@/lib/stores/testing-data-store";

function downloadCsv(table: ApiTestDataTable) {
  const url = URL.createObjectURL(new Blob([exportDataTableCsv(table)], { type: "text/csv" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${table.name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-") || "data"}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function useTestDataTableManager(backendId: string) {
  const tables = useTestingDataStore((state) =>
    state.dataTables.filter((item) => item.backendId === backendId)
  );
  const duplicate = useTestingDataStore((state) => state.duplicateDataTable);
  const remove = useTestingDataStore((state) => state.removeDataTable);
  const [editing, setEditing] = useState<ApiTestDataTable | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  function openEditor(table: ApiTestDataTable | null) {
    setEditing(table);
    setEditorOpen(true);
  }

  return {
    tables,
    editing,
    editorOpen,
    setEditorOpen,
    openEditor,
    duplicate,
    remove,
    downloadCsv,
  };
}
