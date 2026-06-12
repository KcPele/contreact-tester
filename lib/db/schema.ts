import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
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
