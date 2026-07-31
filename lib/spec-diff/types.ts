import type { HttpMethod } from "@/lib/endpoints/types";

/**
 * What changed between two versions of an API contract, and who it hurts.
 *
 * The central idea is that **requests and responses break in opposite
 * directions**. Tightening a request breaks callers — a new required field is
 * one they are not sending. Loosening a response breaks them too — a field they
 * read is suddenly absent. A tool that treats "added a required property" as
 * one thing regardless of position will call half of these backwards.
 */

export type SpecChangeDirection = "request" | "response";

export type SpecChangeImpact =
  /** Existing callers stop working. */
  | "breaking"
  /** Safe for existing callers; new capability. */
  | "additive"
  /** Neither — documentation, description, or ordering. */
  | "neutral";

export type SpecChangeKind =
  | "operation-removed"
  | "operation-added"
  | "parameter-added-required"
  | "parameter-added-optional"
  | "parameter-removed"
  | "parameter-now-required"
  | "parameter-now-optional"
  | "parameter-type-changed"
  | "request-body-now-required"
  | "request-body-now-optional"
  | "request-body-removed"
  | "request-body-added"
  | "response-status-removed"
  | "response-status-added"
  | "response-content-type-changed"
  | "schema-property-added"
  | "schema-property-removed"
  | "schema-property-now-required"
  | "schema-property-now-optional"
  | "schema-type-changed"
  | "schema-enum-narrowed"
  | "schema-enum-widened"
  | "schema-constraint-tightened"
  | "schema-constraint-relaxed";

export type SpecChange = {
  kind: SpecChangeKind;
  impact: SpecChangeImpact;
  /** `GET /posts/{id}` — stable across versions, so changes can be grouped. */
  operationKey: string;
  method: HttpMethod;
  path: string;
  /** Where in the operation, e.g. `response.200.body.items.0.title`. */
  location: string;
  /** Which side of the exchange this sits on, when it matters. */
  direction?: SpecChangeDirection;
  detail: string;
  before?: string;
  after?: string;
};

export type SpecDiffReport = {
  schemaVersion: 1;
  changes: SpecChange[];
  breaking: number;
  additive: number;
  neutral: number;
  /** Operations present in both versions. */
  compared: number;
  /**
   * Operations whose comparison was incomplete because one side documented no
   * schema. Reported so an empty breaking list is never mistaken for proof.
   */
  unchecked: string[];
};
