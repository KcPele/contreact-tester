import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const teams = pgTable("teams", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  inviteCode: text("invite_code").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").unique().notNull(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  role: text("role", { enum: ["admin", "member"] })
    .notNull()
    .default("member"),
  // Bumped on password change/reset — JWTs carrying an older version are
  // rejected, which kills every other session for that user.
  tokenVersion: integer("token_version").notNull().default(0),
  teamId: uuid("team_id")
    .notNull()
    .references(() => teams.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export type UserRole = (typeof users.$inferSelect)["role"];

export const contracts = pgTable("contracts", {
  id: uuid("id").primaryKey().defaultRandom(),
  teamId: uuid("team_id")
    .notNull()
    .references(() => teams.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  address: text("address").notNull(),
  chainId: integer("chain_id").notNull(),
  abi: jsonb("abi").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const endpoints = pgTable("endpoints", {
  id: uuid("id").primaryKey().defaultRandom(),
  teamId: uuid("team_id")
    .notNull()
    .references(() => teams.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  method: text("method").notNull().default("GET"),
  url: text("url").notNull(),
  headers: jsonb("headers").default({}),
  body: jsonb("body"),
  backendId: text("backend_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const activityLog = pgTable("activity_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  teamId: uuid("team_id")
    .notNull()
    .references(() => teams.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .references(() => users.id, { onDelete: "set null" }),
  actorName: text("actor_name").notNull().default(""),
  actorEmail: text("actor_email").notNull(),
  kind: text("kind").notNull(),
  label: text("label").notNull(),
  detail: jsonb("detail"),
  ok: boolean("ok").default(true),
  durationMs: integer("duration_ms"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const workspace = pgTable("workspace", {
  teamId: uuid("team_id")
    .primaryKey()
    .references(() => teams.id, { onDelete: "cascade" }),
  authProfiles: jsonb("auth_profiles").default([]),
  bindings: jsonb("bindings").default({}),
  arrayCounts: jsonb("array_counts").default({}),
  settings: jsonb("settings").default({}),
  panels: jsonb("panels").default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

/**
 * Completed runs, kept server-side so AI analysis can load evidence the caller
 * did not choose.
 *
 * The browser is still the source of truth for authoring; this is an evidence
 * mirror. It exists because a client that supplies its own evidence can ask the
 * model about anything it likes, which defeats the point of a team-scoped
 * loader. Rows are bounded and pruned per backend.
 */
export const testRuns = pgTable(
  "test_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    runId: text("run_id").notNull(),
    backendId: text("backend_id").notNull(),
    name: text("name").notNull(),
    status: text("status").notNull(),
    startedAt: text("started_at").notNull(),
    completedAt: text("completed_at"),
    durationMs: integer("duration_ms"),
    total: integer("total").notNull().default(0),
    passed: integer("passed").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    errors: integer("errors").notNull().default(0),
    skipped: integer("skipped").notNull().default(0),
    /** The full run, already redacted and bounded by the evidence module. */
    run: jsonb("run").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [uniqueIndex("test_runs_team_run_idx").on(table.teamId, table.runId)]
);

/**
 * The portable testing project per backend.
 *
 * Reusing the committed manifest format is deliberate: it is already stripped
 * of base URLs, tokens, secrets, samples, and runtime evidence, so the coverage
 * loader inherits those guarantees instead of restating them.
 */
export const testingProjects = pgTable(
  "testing_projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    backendId: text("backend_id").notNull(),
    contentDigest: text("content_digest").notNull(),
    manifest: jsonb("manifest").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [uniqueIndex("testing_projects_team_backend_idx").on(table.teamId, table.backendId)]
);
