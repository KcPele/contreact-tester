import Papa from "papaparse";
import { z } from "zod";
import type { ApiTestDataRow } from "./types";

const columnSchema = z.string().trim().min(1, "Column names cannot be empty");

export type CsvTableData = {
  columns: string[];
  rows: ApiTestDataRow[];
};

export type CsvParseResult =
  | { ok: true; value: CsvTableData }
  | { ok: false; errors: string[] };

function hash(value: string): string {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return (result >>> 0).toString(36);
}

export function stableDataRowId(
  tableId: string,
  index: number,
  values: Record<string, string>
): string {
  return `row-${hash(`${tableId}:${index}:${JSON.stringify(values)}`)}`;
}

export function parseDataTableCsv(input: string, tableId: string): CsvParseResult {
  const parsed = Papa.parse<string[]>(input, { skipEmptyLines: "greedy" });
  if (parsed.errors.length > 0) {
    return { ok: false, errors: parsed.errors.map((error) => error.message) };
  }
  const [header = [], ...body] = parsed.data;
  const columnsResult = z.array(columnSchema).min(1).safeParse(header);
  if (!columnsResult.success) return { ok: false, errors: ["CSV needs a non-empty header row"] };
  const columns = columnsResult.data;
  if (new Set(columns).size !== columns.length) {
    return { ok: false, errors: ["CSV column names must be unique"] };
  }
  const invalidRow = body.findIndex((row) => row.length !== columns.length);
  if (invalidRow !== -1) {
    return { ok: false, errors: [`CSV row ${invalidRow + 2} has the wrong number of values`] };
  }
  return {
    ok: true,
    value: {
      columns,
      rows: body.map((cells, index) => {
        const values = Object.fromEntries(columns.map((column, cell) => [column, cells[cell]]));
        return { id: stableDataRowId(tableId, index, values), enabled: true, values };
      }),
    },
  };
}

export function exportDataTableCsv(
  table: Pick<CsvTableData, "columns" | "rows">
): string {
  return Papa.unparse([
    table.columns,
    ...table.rows.map((row) => table.columns.map((column) => row.values[column] ?? "")),
  ]);
}
