import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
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

/**
 * Security-relevant decisions, kept apart from the activity log.
 *
 * The activity log is a convenience feed: it is written by the client, trimmed,
 * and read for "what did I just do". An audit event is the opposite — written
 * only by the server, never by a client, and never deleted by the app. Mixing
 * them would mean a client could forge an audit entry or a trim could erase
 * one.
 */
export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    /** Nullable so a removed user never erases the record of what they did. */
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    actorEmail: text("actor_email").notNull(),
    actorRole: text("actor_role").notNull(),
    action: text("action").notNull(),
    subject: text("subject").notNull(),
    subjectId: text("subject_id"),
    /** "allowed" or "denied" — refusals are the entries that matter most. */
    outcome: text("outcome").notNull(),
    reason: text("reason"),
    detail: jsonb("detail"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [index("audit_events_team_created_idx").on(table.teamId, table.createdAt)]
);

/**
 * Scheduled suite runs.
 *
 * The schedule is stored; firing it is a separate concern. A serverless app has
 * no long-lived timer, so an external caller advances the clock and this table
 * is the record of what should have happened and when.
 */
export const runSchedules = pgTable(
  "run_schedules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    backendId: text("backend_id").notNull(),
    name: text("name").notNull(),
    suiteId: text("suite_id"),
    enabled: boolean("enabled").notNull().default(true),
    intervalMinutes: integer("interval_minutes").notNull(),
    /** Alert routing, validated before storage. */
    notifyUrl: text("notify_url"),
    notifyOn: text("notify_on").notNull().default("on-failure"),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    lastStatus: text("last_status"),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [index("run_schedules_team_idx").on(table.teamId, table.backendId)]
);

/**
 * Work claimed by a self-hosted runner.
 *
 * A runner inside a private network cannot be reached from here, so it polls
 * and claims instead. `claimedAt` plus `claimedBy` is the lease: an abandoned
 * job becomes claimable again rather than being lost.
 */
export const runnerJobs = pgTable(
  "runner_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    backendId: text("backend_id").notNull(),
    status: text("status").notNull().default("queued"),
    manifest: jsonb("manifest").notNull(),
    suiteId: text("suite_id"),
    claimedBy: text("claimed_by"),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    result: jsonb("result"),
    error: text("error"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [index("runner_jobs_team_status_idx").on(table.teamId, table.status)]
);

/** Runner registrations. The token is stored hashed, never in plain text. */
export const runners = pgTable("runners", {
  id: uuid("id").primaryKey().defaultRandom(),
  teamId: uuid("team_id")
    .notNull()
    .references(() => teams.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

/**
 * User-defined automations (security scans, frontend audits, uptime, TLS,
 * header drift, suite runs). Triggered by schedule, manually, or by a GitHub
 * push. The GitHub secret is derived from the server key and
 * `secretVersion`, never stored.
 */
export const automations = pgTable(
  "automations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    type: text("type").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    config: jsonb("config").notNull(),
    triggers: jsonb("triggers").notNull(),
    notify: jsonb("notify").notNull(),
    state: jsonb("state").notNull().default({}),
    secretVersion: integer("secret_version").notNull().default(1),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    lastStatus: text("last_status"),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [index("automations_team_idx").on(table.teamId)]
);

/** Bounded run history per automation (pruned to the newest 50). */
export const automationRuns = pgTable(
  "automation_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    automationId: uuid("automation_id")
      .notNull()
      .references(() => automations.id, { onDelete: "cascade" }),
    teamId: uuid("team_id").notNull(),
    trigger: text("trigger").notNull(),
    status: text("status").notNull(),
    summary: text("summary").notNull(),
    metrics: jsonb("metrics").notNull().default({}),
    commit: jsonb("commit"),
    report: jsonb("report"),
    durationMs: integer("duration_ms").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [index("automation_runs_automation_idx").on(table.automationId, table.startedAt)]
);
