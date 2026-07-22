import { z } from "zod";

const identifier = z.string().trim().min(1).max(80).regex(
  /^[A-Za-z_][\w.-]*$/,
  "Use letters, numbers, underscores, dots, or hyphens; start with a letter or underscore"
);
const id = z.string().min(1).max(160);
const timestamp = z.string().datetime();

export const environmentVariableSchema = z.object({
  id,
  name: identifier,
  value: z.string().max(20_000),
});

export const secretReferenceSchema = z.object({
  id,
  name: identifier,
  source: z.enum(["runtime", "backend-token"]),
  reference: z.string().trim().min(1).max(500),
});

export const apiTestEnvironmentSchema = z.object({
  id,
  backendId: id,
  name: z.string().trim().min(1, "Environment name is required").max(100),
  variables: z.array(environmentVariableSchema).max(100),
  secretReferences: z.array(secretReferenceSchema).max(100),
  createdAt: timestamp,
  updatedAt: timestamp,
}).superRefine((environment, context) => {
  const names = [
    ...environment.variables.map((item) => item.name),
    ...environment.secretReferences.map((item) => item.name),
  ];
  if (new Set(names).size !== names.length) {
    context.addIssue({ code: "custom", message: "Variable names must be unique" });
  }
  const ids = [
    ...environment.variables.map((item) => item.id),
    ...environment.secretReferences.map((item) => item.id),
  ];
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: "custom", message: "Variable IDs must be unique" });
  }
});

export const apiTestDataRowSchema = z.object({
  id,
  enabled: z.boolean(),
  values: z.record(z.string(), z.string()),
});

export const apiTestDataTableSchema = z.object({
  id,
  backendId: id,
  name: z.string().trim().min(1, "Data table name is required").max(100),
  columns: z.array(identifier).min(1, "Add at least one column").max(100),
  rows: z.array(apiTestDataRowSchema).max(10_000),
  createdAt: timestamp,
  updatedAt: timestamp,
}).superRefine((table, context) => {
  if (new Set(table.columns).size !== table.columns.length) {
    context.addIssue({ code: "custom", path: ["columns"], message: "Column names must be unique" });
  }
  if (new Set(table.rows.map((row) => row.id)).size !== table.rows.length) {
    context.addIssue({ code: "custom", path: ["rows"], message: "Row IDs must be unique" });
  }
  const expectedKeys = [...table.columns].sort().join("\u0000");
  table.rows.forEach((row, index) => {
    if (Object.keys(row.values).sort().join("\u0000") !== expectedKeys) {
      context.addIssue({
        code: "custom",
        path: ["rows", index, "values"],
        message: "Row values must match the table columns exactly",
      });
    }
  });
});

export const testingDataPersistedSchema = z.object({
  environments: z.array(apiTestEnvironmentSchema),
  activeEnvironmentIds: z.record(z.string(), z.string()),
  dataTables: z.array(apiTestDataTableSchema),
});

export type TestingDataPersisted = z.infer<typeof testingDataPersistedSchema>;

function uniqueById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function normalizeEnvironmentInput(input: unknown): unknown {
  if (!input || typeof input !== "object") return input;
  const source = input as Record<string, unknown>;
  const variables = Array.isArray(source.variables)
    ? uniqueById(source.variables.filter((item): item is { id: string } =>
        Boolean(item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string")
      ))
    : source.variables;
  const secrets = Array.isArray(source.secretReferences)
    ? uniqueById(source.secretReferences.filter((item): item is { id: string } =>
        Boolean(item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string")
      ))
    : source.secretReferences;
  return { ...source, variables, secretReferences: secrets };
}

function normalizeTableInput(input: unknown): unknown {
  if (!input || typeof input !== "object") return input;
  const source = input as Record<string, unknown>;
  const columns = Array.isArray(source.columns)
    ? source.columns.filter((column): column is string => typeof column === "string")
    : [];
  const rows = Array.isArray(source.rows)
    ? uniqueById(source.rows.filter((item): item is { id: string } =>
        Boolean(item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string")
      )).map((row) => {
        const sourceRow = row as Record<string, unknown>;
        const values = sourceRow.values && typeof sourceRow.values === "object"
          ? sourceRow.values as Record<string, unknown>
          : {};
        return {
          ...sourceRow,
          values: Object.fromEntries(columns.map((column) => [
            column,
            typeof values[column] === "string" ? values[column] : "",
          ])),
        };
      })
    : source.rows;
  return { ...source, columns, rows };
}

export function sanitizeTestingDataPersisted(input: unknown): TestingDataPersisted {
  if (!input || typeof input !== "object") {
    return { environments: [], activeEnvironmentIds: {}, dataTables: [] };
  }
  const source = input as Record<string, unknown>;
  const environments = Array.isArray(source.environments)
    ? uniqueById(source.environments.flatMap((item) => {
        const parsed = apiTestEnvironmentSchema.safeParse(normalizeEnvironmentInput(item));
        return parsed.success ? [parsed.data] : [];
      }))
    : [];
  const dataTables = Array.isArray(source.dataTables)
    ? uniqueById(source.dataTables.flatMap((item) => {
        const parsed = apiTestDataTableSchema.safeParse(normalizeTableInput(item));
        return parsed.success ? [parsed.data] : [];
      }))
    : [];
  const environmentById = new Map(environments.map((item) => [item.id, item]));
  const activeSource = source.activeEnvironmentIds && typeof source.activeEnvironmentIds === "object"
    ? source.activeEnvironmentIds as Record<string, unknown>
    : {};
  const activeEnvironmentIds = Object.fromEntries(
    Object.entries(activeSource).flatMap(([backendId, environmentId]) => {
      const environment = typeof environmentId === "string"
        ? environmentById.get(environmentId)
        : undefined;
      return environment?.backendId === backendId ? [[backendId, environmentId]] : [];
    })
  ) as Record<string, string>;
  for (const environment of environments) {
    activeEnvironmentIds[environment.backendId] ??= environment.id;
  }
  return { environments, activeEnvironmentIds, dataTables };
}
