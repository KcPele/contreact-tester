import { stableHash } from "@/lib/swagger/hash";
import { compareCodeUnits } from "../deterministic-order";

/**
 * Findings from tools that read source or bytecode.
 *
 * Import only, and the delivery plan says why: real analysis needs the contract
 * source or its compiled form, which is outside this tool's ABI-only
 * constraint. Rebuilding Slither badly would be worse than reading its output
 * well.
 *
 * The value added here is **lifecycle**. A scanner re-reports everything on
 * every run, so its raw output cannot gate a deploy — the same twelve findings
 * appear forever and the gate is either always red or switched off. Identity,
 * triage state, and a deliberate suppression are what turn a stream into a
 * decision.
 */

export type FindingSource = "slither" | "echidna" | "halmos" | "sarif" | "manual";

export type FindingSeverity = "critical" | "high" | "medium" | "low" | "informational";

export type FindingStatus =
  | "new"
  /** Seen, judged real, not yet fixed. */
  | "acknowledged"
  /** Judged not to apply. Requires a reason. */
  | "accepted-risk"
  | "fixed";

export type SecurityFinding = {
  /** Stable across scans, so triage survives the next run. */
  id: string;
  source: FindingSource;
  ruleId: string;
  severity: FindingSeverity;
  title: string;
  description: string;
  location?: string;
  contractId?: string;
  firstSeenAt: string;
  lastSeenAt: string;
  status: FindingStatus;
  /** Required to move to accepted-risk. */
  justification?: string;
  triagedBy?: string;
};

const SEVERITY_ORDER: FindingSeverity[] = [
  "critical",
  "high",
  "medium",
  "low",
  "informational",
];

/**
 * Identity is the rule plus where it fires, never the message.
 *
 * Tool messages contain line numbers and quoted source, so keying on them would
 * make a finding "new" again after an unrelated edit and silently discard its
 * triage.
 */
export function findingIdentity(input: {
  source: FindingSource;
  ruleId: string;
  location?: string;
  contractId?: string;
}): string {
  return `finding-${stableHash(
    [input.source, input.ruleId, input.contractId ?? "", input.location ?? ""].join("|")
  )}`;
}

function normalizeSeverity(value: unknown): FindingSeverity {
  const text = String(value ?? "").toLowerCase();
  if (text.includes("critical")) return "critical";
  if (text.includes("high") || text === "error") return "high";
  if (text.includes("medium") || text === "warning") return "medium";
  if (text.includes("low")) return "low";
  // An unrecognised severity becomes informational rather than being dropped:
  // losing a finding is worse than under-rating one, and it stays visible.
  return "informational";
}

export type ParsedFinding = Omit<
  SecurityFinding,
  "firstSeenAt" | "lastSeenAt" | "status" | "justification" | "triagedBy"
>;

export type IngestionResult =
  | { ok: true; findings: ParsedFinding[]; source: FindingSource; warnings: string[] }
  | { ok: false; error: string };

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : undefined;
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

function parseSlither(root: UnknownRecord, contractId?: string): ParsedFinding[] {
  const results = record(root.results);
  const detectors = Array.isArray(results?.detectors) ? results.detectors : [];
  return detectors.flatMap((entry) => {
    const detector = record(entry);
    if (!detector) return [];
    const elements = Array.isArray(detector.elements) ? detector.elements : [];
    const first = record(elements[0]);
    const mapping = record(first?.source_mapping);
    const location = mapping
      ? `${text(mapping.filename_short, "unknown")}:${String(
          Array.isArray(mapping.lines) ? mapping.lines[0] ?? "" : ""
        )}`
      : undefined;
    const ruleId = text(detector.check, "unknown");
    return [
      {
        id: findingIdentity({ source: "slither", ruleId, ...(location ? { location } : {}), ...(contractId ? { contractId } : {}) }),
        source: "slither" as const,
        ruleId,
        severity: normalizeSeverity(detector.impact),
        title: ruleId,
        description: text(detector.description, "No description supplied."),
        ...(location ? { location } : {}),
        ...(contractId ? { contractId } : {}),
      },
    ];
  });
}

function parseSarif(root: UnknownRecord, contractId?: string): ParsedFinding[] {
  const runs = Array.isArray(root.runs) ? root.runs : [];
  return runs.flatMap((runEntry) => {
    const run = record(runEntry);
    const tool = record(record(run?.tool)?.driver);
    const toolName = text(tool?.name, "sarif").toLowerCase();
    const source: FindingSource = toolName.includes("slither")
      ? "slither"
      : toolName.includes("echidna")
        ? "echidna"
        : toolName.includes("halmos")
          ? "halmos"
          : "sarif";
    const results = Array.isArray(run?.results) ? run.results : [];
    return results.flatMap((resultEntry) => {
      const result = record(resultEntry);
      if (!result) return [];
      const ruleId = text(result.ruleId, "unknown");
      const location = record(
        record(record(Array.isArray(result.locations) ? result.locations[0] : undefined)
          ?.physicalLocation)?.artifactLocation
      );
      const uri = text(location?.uri);
      return [
        {
          id: findingIdentity({
            source,
            ruleId,
            ...(uri ? { location: uri } : {}),
            ...(contractId ? { contractId } : {}),
          }),
          source,
          ruleId,
          severity: normalizeSeverity(result.level),
          title: ruleId,
          description: text(record(result.message)?.text, "No description supplied."),
          ...(uri ? { location: uri } : {}),
          ...(contractId ? { contractId } : {}),
        },
      ];
    });
  });
}

/**
 * Reads a scanner's output, detecting the format from its shape.
 *
 * An unrecognised document is refused rather than partially read: a silent
 * empty import reads exactly like a clean scan.
 */
export function ingestFindings(input: {
  document: unknown;
  contractId?: string;
}): IngestionResult {
  const root = record(input.document);
  if (!root) return { ok: false, error: "The document is not a JSON object." };

  if (Array.isArray(root.runs) && typeof root.version === "string") {
    const findings = parseSarif(root, input.contractId);
    return {
      ok: true,
      source: "sarif",
      findings,
      warnings: findings.length === 0 ? ["The SARIF document contained no results."] : [],
    };
  }

  if (record(root.results)?.detectors !== undefined) {
    const findings = parseSlither(root, input.contractId);
    return {
      ok: true,
      source: "slither",
      findings,
      warnings:
        root.success === false ? ["Slither reported that analysis did not complete."] : [],
    };
  }

  return {
    ok: false,
    error:
      "Unrecognised format. Supply Slither JSON (`--json`) or a SARIF document from Echidna or Halmos.",
  };
}

/**
 * Merges a scan into the existing set, preserving triage.
 *
 * A finding that stops appearing is marked `fixed` rather than deleted: the
 * record that it once existed is what makes a regression visible next time.
 */
export function mergeFindings(input: {
  existing: readonly SecurityFinding[];
  incoming: readonly ParsedFinding[];
  now: string;
}): { findings: SecurityFinding[]; added: number; resolved: number; unchanged: number } {
  const existingById = new Map(input.existing.map((entry) => [entry.id, entry]));
  const incomingIds = new Set(input.incoming.map((entry) => entry.id));
  const merged: SecurityFinding[] = [];
  let added = 0;
  let unchanged = 0;

  for (const finding of input.incoming) {
    const previous = existingById.get(finding.id);
    if (!previous) {
      added += 1;
      merged.push({
        ...finding,
        firstSeenAt: input.now,
        lastSeenAt: input.now,
        status: "new",
      });
      continue;
    }
    unchanged += 1;
    merged.push({
      ...finding,
      firstSeenAt: previous.firstSeenAt,
      lastSeenAt: input.now,
      // A finding that reappears after being marked fixed is genuinely new
      // again; any other triage decision survives the rescan.
      status: previous.status === "fixed" ? "new" : previous.status,
      ...(previous.justification ? { justification: previous.justification } : {}),
      ...(previous.triagedBy ? { triagedBy: previous.triagedBy } : {}),
    });
  }

  let resolved = 0;
  for (const previous of input.existing) {
    if (incomingIds.has(previous.id)) continue;
    if (previous.status !== "fixed") resolved += 1;
    merged.push({ ...previous, status: "fixed", lastSeenAt: previous.lastSeenAt });
  }

  return {
    findings: merged.sort(
      (left, right) =>
        SEVERITY_ORDER.indexOf(left.severity) - SEVERITY_ORDER.indexOf(right.severity) ||
        compareCodeUnits(left.id, right.id)
    ),
    added,
    resolved,
    unchanged,
  };
}

export type SecurityGatePolicy = {
  /** Severities that block a deploy while untriaged. */
  blockingSeverities: FindingSeverity[];
};

export const DEFAULT_SECURITY_GATE: SecurityGatePolicy = {
  blockingSeverities: ["critical", "high"],
};

export type SecurityGateDecision = {
  blocked: boolean;
  blocking: SecurityFinding[];
  /** Findings a human deliberately accepted, listed so the choice stays visible. */
  accepted: SecurityFinding[];
  reason: string;
};

/**
 * The deploy question.
 *
 * `new` and `acknowledged` block; `accepted-risk` does not, but is listed
 * anyway. A suppression that disappears from the report is a suppression nobody
 * revisits.
 */
export function evaluateSecurityGate(input: {
  findings: readonly SecurityFinding[];
  policy?: SecurityGatePolicy;
}): SecurityGateDecision {
  const policy = input.policy ?? DEFAULT_SECURITY_GATE;
  const relevant = input.findings.filter((finding) =>
    policy.blockingSeverities.includes(finding.severity)
  );
  const blocking = relevant.filter(
    (finding) => finding.status === "new" || finding.status === "acknowledged"
  );
  const accepted = relevant.filter((finding) => finding.status === "accepted-risk");

  return {
    blocked: blocking.length > 0,
    blocking,
    accepted,
    reason:
      blocking.length > 0
        ? `${blocking.length} untriaged ${policy.blockingSeverities.join("/")} finding(s).`
        : accepted.length > 0
          ? `${accepted.length} finding(s) accepted as risk.`
          : "No blocking findings.",
  };
}

export type TriageResult =
  | { ok: true; finding: SecurityFinding }
  | { ok: false; error: string };

export function triageFinding(
  finding: SecurityFinding,
  input: { status: FindingStatus; justification?: string; triagedBy: string }
): TriageResult {
  if (input.status === "accepted-risk" && !input.justification?.trim()) {
    // Accepting a risk without saying why is indistinguishable from ignoring
    // it, and leaves nobody to ask when it matters.
    return { ok: false, error: "Accepting a risk requires a justification." };
  }
  return {
    ok: true,
    finding: {
      ...finding,
      status: input.status,
      ...(input.justification?.trim() ? { justification: input.justification.trim() } : {}),
      triagedBy: input.triagedBy,
    },
  };
}
