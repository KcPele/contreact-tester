import { AbilityBuilder, createMongoAbility, type MongoAbility } from "@casl/ability";
import type { UserRole } from "@/lib/db/schema";

/**
 * Who may do what.
 *
 * Contracts are versioned artifacts, not documents: changing one affects every
 * consumer of the API. So the destructive operations — publishing a breaking
 * version, deprecating an operation, approving a production run — are separated
 * from everyday authoring rather than gated by a single "is logged in" check.
 *
 * The rules live here and nowhere else. A component asking `can("publish", ...)`
 * is asking one question of one source, which is what keeps a permission from
 * being enforced in the UI and forgotten in the route.
 */

export type AppSubject =
  | "Endpoint"
  | "TestCase"
  | "Suite"
  | "Workflow"
  | "Run"
  | "ApiContract"
  | "ConsumerContract"
  | "Deprecation"
  | "GatePolicy"
  | "Team"
  | "Automation"
  | "Audit"
  | "all";

export type AppAction =
  | "read"
  | "create"
  | "update"
  | "delete"
  | "run"
  /** Cut a new contract version that consumers will see. */
  | "publish"
  /** Mark an operation for removal, starting its migration window. */
  | "deprecate"
  /** Allow a run against an environment marked production. */
  | "approve-production";

export type AppAbility = MongoAbility<[AppAction, AppSubject]>;

export type AbilityActor = {
  role: UserRole;
};

/**
 * Members author freely and run tests; admins additionally control anything a
 * consumer of the API can observe.
 *
 * The split is deliberate: authoring a test is reversible and local, while
 * publishing a breaking version or approving a production run is neither.
 */
export function defineAbilityFor(actor: AbilityActor): AppAbility {
  const { can, build } = new AbilityBuilder<AppAbility>(createMongoAbility);

  can("read", "all");
  can(["create", "update", "delete"], "Endpoint");
  can(["create", "update", "delete"], "TestCase");
  can(["create", "update", "delete"], "Suite");
  can(["create", "update", "delete"], "Workflow");
  can("run", "Run");
  can(["create", "update", "delete", "run"], "Automation");
  can("run", "Audit");

  if (actor.role === "admin") {
    can(["create", "update", "delete"], "ApiContract");
    can(["create", "update", "delete"], "ConsumerContract");
    can(["create", "update", "delete"], "GatePolicy");
    can("publish", "ApiContract");
    can("deprecate", "Deprecation");
    can("approve-production", "Run");
    can(["update", "delete"], "Team");
  }

  return build();
}

/** Used by server routes, where a missing session means no ability at all. */
export function abilityForSession(session: { role: UserRole } | null): AppAbility {
  if (!session) {
    const { build } = new AbilityBuilder<AppAbility>(createMongoAbility);
    return build();
  }
  return defineAbilityFor(session);
}
