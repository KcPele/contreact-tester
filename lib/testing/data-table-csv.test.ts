import { describe, expect, test } from "vitest";
import { exportDataTableCsv, parseDataTableCsv } from "./data-table-csv";

describe("data table CSV", () => {
  test("parses quoted cells and creates stable row ids", () => {
    const csv = 'name,note\nAda,"hello, world"\nLinus,"say ""hi"""';
    const first = parseDataTableCsv(csv, "table-one");
    const second = parseDataTableCsv(csv, "table-one");

    expect(first).toEqual(second);
    expect(first.ok && first.value.rows.map((row) => row.id)).toEqual(
      second.ok && second.value.rows.map((row) => row.id)
    );
    expect(first.ok && first.value.rows[1].values.note).toBe('say "hi"');
  });

  test("round-trips empty values, commas, quotes, and newlines", () => {
    const table = {
      columns: ["name", "note", "empty"],
      rows: [{
        id: "row-one",
        enabled: true,
        values: { name: "Ada", note: 'hello,\n"world"', empty: "" },
      }],
    };
    const parsed = parseDataTableCsv(exportDataTableCsv(table), "table-one");

    expect(parsed).toMatchObject({
      ok: true,
      value: { columns: table.columns, rows: [{ enabled: true, values: table.rows[0].values }] },
    });
  });

  test("rejects duplicate headers and malformed row widths", () => {
    expect(parseDataTableCsv("name,name\nAda,Lovelace", "table-one").ok).toBe(false);
    expect(parseDataTableCsv("name,role\nAda", "table-one").ok).toBe(false);
  });
});
