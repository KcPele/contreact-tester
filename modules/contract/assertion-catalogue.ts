import type {
  ContractAssertionKind,
  ContractExecutionMode,
} from "@/lib/testing/contract-types";

export type ContractAssertionFieldInput =
  | "text"
  | "path"
  | "decimal"
  | "integer"
  | "value"
  | "values"
  | "boolean"
  | "select"
  | "json"
  | "target-kind"
  | "target-value";

export type ContractAssertionEditorField = {
  key: string;
  label: string;
  input: ContractAssertionFieldInput;
  placeholder?: string;
  optional?: boolean;
  options?: readonly { value: string; label: string }[];
};

export type ContractAssertionEditorGroup =
  | "Return value"
  | "Revert"
  | "Events"
  | "State delta"
  | "Gas"
  | "Receipt"
  | "ABI shape";

export type ContractAssertionEditorDefinition = {
  label: string;
  group: ContractAssertionEditorGroup;
  /** Execution modes in which this kind can meaningfully evaluate. */
  modes: readonly ContractExecutionMode[];
  fields: readonly ContractAssertionEditorField[];
  defaultConfig: Record<string, unknown>;
};

const ALL_MODES = ["read", "simulate", "write"] as const;
const READ_MODES = ["read", "simulate"] as const;
const WRITE_MODES = ["write"] as const;
const GAS_MODES = ["simulate", "write"] as const;

const path = {
  key: "path",
  label: "Output path (optional)",
  input: "path",
  optional: true,
  placeholder: "0 or owner",
} as const;
const eventName = {
  key: "name",
  label: "Event name",
  input: "text",
  placeholder: "Transfer",
} as const;
const signature = {
  key: "signature",
  label: "Function signature",
  input: "text",
  placeholder: "transfer(address,uint256)",
} as const;

function definition(
  label: string,
  group: ContractAssertionEditorGroup,
  modes: readonly ContractExecutionMode[],
  defaultConfig: Record<string, unknown>,
  ...fields: ContractAssertionEditorField[]
): ContractAssertionEditorDefinition {
  return { label, group, modes, defaultConfig, fields };
}

export const CONTRACT_ASSERTION_CATALOGUE: Record<
  ContractAssertionKind,
  ContractAssertionEditorDefinition
> = {
  "return-equals": definition("Return value equals", "Return value", READ_MODES, { value: "" },
    path,
    { key: "value", label: "Expected value", input: "value", placeholder: "1000 or 0x…" }),
  "return-in": definition("Return value is one of", "Return value", READ_MODES, { values: [] },
    path,
    { key: "values", label: "Expected values", input: "values", placeholder: "0, 1, 1000" }),
  "return-type": definition("Return value type", "Return value", READ_MODES, { valueType: "integer" },
    path,
    {
      key: "valueType",
      label: "Expected type",
      input: "select",
      options: [
        { value: "integer", label: "Integer" },
        { value: "address", label: "Address" },
        { value: "boolean", label: "Boolean" },
        { value: "string", label: "String" },
        { value: "bytes", label: "Bytes" },
        { value: "array", label: "Array" },
        { value: "tuple", label: "Tuple" },
      ],
    }),
  "return-numeric-gt": definition("Return value greater than", "Return value", READ_MODES, { value: "0" },
    path,
    { key: "value", label: "Bound (exclusive)", input: "decimal", placeholder: "0" }),
  "return-numeric-gte": definition("Return value at least", "Return value", READ_MODES, { value: "0" },
    path,
    { key: "value", label: "Bound (inclusive)", input: "decimal", placeholder: "0" }),
  "return-numeric-lt": definition("Return value less than", "Return value", READ_MODES, { value: "0" },
    path,
    { key: "value", label: "Bound (exclusive)", input: "decimal", placeholder: "1000" }),
  "return-numeric-lte": definition("Return value at most", "Return value", READ_MODES, { value: "0" },
    path,
    { key: "value", label: "Bound (inclusive)", input: "decimal", placeholder: "1000" }),
  "return-numeric-between": definition("Return value between", "Return value", READ_MODES,
    { min: "0", max: "1000", inclusiveMin: true, inclusiveMax: true },
    path,
    { key: "min", label: "Minimum", input: "decimal" },
    { key: "max", label: "Maximum", input: "decimal" },
    { key: "inclusiveMin", label: "Include minimum", input: "boolean", optional: true },
    { key: "inclusiveMax", label: "Include maximum", input: "boolean", optional: true }),
  "reverts": definition("Reverts", "Revert", ALL_MODES, {}),
  "does-not-revert": definition("Does not revert", "Revert", ALL_MODES, {}),
  "revert-error-name": definition("Reverts with custom error", "Revert", ALL_MODES, { name: "" },
    { key: "name", label: "Custom error name", input: "text", placeholder: "InsufficientBalance" }),
  "revert-error-args": definition("Reverts with error arguments", "Revert", ALL_MODES, { name: "", args: {} },
    { key: "name", label: "Custom error name", input: "text", placeholder: "InsufficientBalance" },
    { key: "args", label: "Expected arguments (JSON)", input: "json", placeholder: '{ "balance": "500" }' }),
  "revert-reason-contains": definition("Revert reason mentions", "Revert", ALL_MODES, { text: "", caseSensitive: false },
    { key: "text", label: "Expected text", input: "text", placeholder: "insufficient" },
    { key: "caseSensitive", label: "Case sensitive", input: "boolean", optional: true }),
  "event-emitted": definition("Event is emitted", "Events", WRITE_MODES, { name: "" }, eventName),
  "event-absent": definition("Event is not emitted", "Events", WRITE_MODES, { name: "" }, eventName),
  "event-count": definition("Event emitted N times", "Events", WRITE_MODES, { name: "", count: 1 },
    eventName,
    { key: "count", label: "Times emitted", input: "integer" }),
  "event-arg-equals": definition("Event argument equals", "Events", WRITE_MODES, { name: "", arg: "", value: "", occurrence: 0 },
    eventName,
    { key: "arg", label: "Argument name", input: "text", placeholder: "to" },
    { key: "value", label: "Expected value", input: "value", placeholder: "1000 or 0x…" },
    { key: "occurrence", label: "Occurrence (0 = first)", input: "integer", optional: true }),
  "event-sequence": definition("Events emitted in order", "Events", WRITE_MODES, { names: [] },
    { key: "names", label: "Event names, in order", input: "values", placeholder: "Approval, Transfer" }),
  "state-delta-direction": definition("State changes direction", "State delta", ALL_MODES,
    { target: { kind: "return-value", signature: "totalSupply()" }, direction: "unchanged" },
    { key: "targetKind", label: "Observe", input: "target-kind" },
    { key: "targetValue", label: "Target", input: "target-value", placeholder: "totalSupply()" },
    {
      key: "direction",
      label: "Direction",
      input: "select",
      options: [
        { value: "increases", label: "Increases" },
        { value: "decreases", label: "Decreases" },
        { value: "unchanged", label: "Stays unchanged" },
        { value: "changes", label: "Changes" },
      ],
    }),
  "state-delta-equals": definition("State changes by exact amount", "State delta", ALL_MODES,
    { target: { kind: "return-value", signature: "totalSupply()" }, delta: "0" },
    { key: "targetKind", label: "Observe", input: "target-kind" },
    { key: "targetValue", label: "Target", input: "target-value", placeholder: "totalSupply()" },
    { key: "delta", label: "Exact delta", input: "decimal", placeholder: "-1000" }),
  "gas-under": definition("Gas under budget", "Gas", GAS_MODES, { max: "100000" },
    { key: "max", label: "Gas budget (exclusive)", input: "decimal", placeholder: "100000" }),
  "receipt-status": definition("Receipt status", "Receipt", WRITE_MODES, { status: "success" },
    {
      key: "status",
      label: "Expected status",
      input: "select",
      options: [
        { value: "success", label: "Success" },
        { value: "reverted", label: "Reverted" },
      ],
    }),
  "receipt-confirmations-min": definition("Minimum confirmations", "Receipt", WRITE_MODES, { min: 1 },
    { key: "min", label: "At least N confirmations", input: "integer" }),
  "receipt-log-count": definition("Receipt log count", "Receipt", WRITE_MODES, { min: 1 },
    { key: "min", label: "Minimum logs", input: "integer", optional: true },
    { key: "max", label: "Maximum logs", input: "integer", optional: true }),
  "abi-function-exists": definition("Function exists in the ABI", "ABI shape", ALL_MODES, { signature: "" }, signature),
  "abi-function-mutability": definition("Function mutability", "ABI shape", ALL_MODES,
    { signature: "", expected: "view" },
    signature,
    {
      key: "expected",
      label: "Expected mutability",
      input: "select",
      options: [
        { value: "view", label: "view" },
        { value: "pure", label: "pure" },
        { value: "nonpayable", label: "nonpayable" },
        { value: "payable", label: "payable" },
      ],
    }),
  "abi-function-selector": definition("Function selector", "ABI shape", ALL_MODES,
    { signature: "", selector: "" },
    signature,
    { key: "selector", label: "Expected selector", input: "text", placeholder: "0xa9059cbb" }),
};

/** The kinds meaningful for a case's execution mode, grouped for the picker. */
export function contractAssertionKindsForMode(
  mode: ContractExecutionMode
): Map<ContractAssertionEditorGroup, ContractAssertionKind[]> {
  const groups = new Map<ContractAssertionEditorGroup, ContractAssertionKind[]>();
  for (const [kind, definition] of Object.entries(CONTRACT_ASSERTION_CATALOGUE)) {
    if (!definition.modes.includes(mode)) continue;
    const list = groups.get(definition.group) ?? [];
    list.push(kind as ContractAssertionKind);
    groups.set(definition.group, list);
  }
  return groups;
}
