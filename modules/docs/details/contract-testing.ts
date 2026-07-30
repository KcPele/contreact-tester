import type { DocDetail } from "../detail-types";

export const CONTRACT_TESTING_DETAIL: DocDetail = {
  slug: "contract-testing",
  overviewSectionId: "contract-testing",
  title: "Test smart contracts",
  description:
    "Capture contract calls as saved test cases with typed inputs, an execution mode, and a caller identity — the same run and report surface as backend tests.",
  intro: [
    "Contract testing is ABI-driven: a test case is a function signature, its inputs, an execution mode, and a set of assertions, all derived from the registered ABI, address, and chain. There is no Solidity source, compiler, or deployment pipeline involved — the same viem stack that powers the contract page executes the cases.",
    "Cases live in the Tests tab of each contract page and are stored in your browser alongside the contract itself.",
  ],
  sections: [
    {
      id: "save",
      title: "Save a call as a test case",
      steps: [
        "Open the contract page and find the function in the Read or Write tab.",
        "Fill in the inputs — including payable value when the function accepts one — until every field validates.",
        "Choose “Save as test”, name the case, and confirm.",
        "The case appears in the Tests tab, where it can be enabled, disabled, duplicated, or deleted.",
      ],
      note: "Saving requires every input to validate first. A case always replays exactly what validated — boundary values like zero addresses or maximum uints are legitimate inputs, malformed values never are.",
    },
    {
      id: "anatomy",
      title: "Anatomy of a contract test case",
      items: [
        { term: "Function", text: "The canonical ABI signature, e.g. transfer(address,uint256). Overloads are distinct cases because signatures include the parameter types." },
        { term: "Inputs", text: "The raw typed inputs captured from the form — addresses, integers, bytes, tuples, and arrays — plus the row counts of any dynamic arrays, so the call is rebuilt deterministically." },
        { term: "Execution mode", text: "read calls via eth_call. simulate runs the transaction without mining it. write sends a real transaction and always requires an explicit per-run opt-in.", config: "mode: \"read\" | \"simulate\" | \"write\"" },
        { term: "Caller", text: "Who the call comes from: the anonymous view, the connected wallet, or a fixed impersonated address (reads and simulations only)." },
        { term: "Value", text: "The decimal native-token amount for payable functions, e.g. \"0.01\". Absent means zero." },
        { term: "Gas limit", text: "Optional override in gas units; absent means the node estimates." },
        { term: "Block tag", text: "latest, or a pinned block height as a decimal string for reproducible reads of historical state." },
        { term: "Source", text: "manual cases are saved by you; generated cases come from ABI-based baseline generation and arrive disabled pending review." },
      ],
    },
    {
      id: "comparison-rules",
      title: "How values compare",
      paragraphs: [
        "Every contract assertion is evaluated with three comparison rules designed to eliminate the most common false failures in ABI-driven testing.",
      ],
      items: [
        { term: "BigInt-safe", text: "Integer values never pass through JavaScript numbers. A uint256 maximum compares exactly, with no precision loss past 2^53.", example: "115792089237316195423570985008687907853269984665640564039457584007913129639935" },
        { term: "Decimal-aware", text: "When a decoded integer compares against your expected value, both sides compare as exact decimals — \"1.0\", \"1\", and 1 all match.", example: "expected \"1000\" matches returned 1000" },
        { term: "Checksum-insensitive", text: "Addresses compare case-insensitively, so a pasted lowercase address matches an EIP-55 checksummed return value. Other strings, including bytes, compare exactly.", example: "0xbb4cdb9c… matches 0xbb4CdB9C…" },
      ],
    },
    {
      id: "assertion-authoring",
      title: "Author assertions",
      paragraphs: [
        "Expand a case in the Tests tab to manage its assertions. The kind picker is filtered to the case's execution mode: return-value kinds apply to reads and simulations, event and receipt kinds require a mined write transaction, gas kinds apply where gas is measured, and revert, state-delta, and ABI-shape kinds apply everywhere.",
        "Expected values are typed as plain text and interpreted as JSON when possible — 1000 becomes a number, true a boolean, and anything else stays a string. Integers beyond the float-safe range always stay strings, so a uint256 expectation never loses precision.",
      ],
      note: "A case without assertions always passes. That is useful as a snapshot or an invariant step, but a case only verifies something once it carries at least one enabled assertion.",
    },
    {
      id: "family-return",
      title: "Return value assertions",
      paragraphs: [
        "Evaluated against the decoded return value of a read or simulation. An output path addresses within the result: a positional output (\"0\"), a named output (\"owner\"), or a nested member (\"0.spender\"). No path means the whole result.",
      ],
      items: [
        { term: "Return value equals", text: "Structural equality with the comparison rules above — bigint-safe, decimal-aware, checksum-insensitive.", config: "{ \"path\": \"0\", \"value\": \"1000\" }" },
        { term: "Return value is one of", text: "The value matches any candidate in the set." },
        { term: "Return value type", text: "The observed type of the decoded value: integer, address, boolean, string, bytes, array, or tuple." },
        { term: "Numeric comparisons", text: "Greater than, at least, less than, at most, and between — exact decimal bounds at arbitrary precision, with inclusive or exclusive edges.", config: "{ \"value\": \"1000000000000000000\" }" },
      ],
    },
    {
      id: "family-revert",
      title: "Revert assertions",
      paragraphs: [
        "Evaluated against the revert behaviour of the call in any mode. A mined write that reverted on-chain counts as a revert.",
      ],
      items: [
        { term: "Reverts / does not revert", text: "The call must fail, or must succeed — the backbone of access-control probes." },
        { term: "Reverts with custom error", text: "The decoded custom-error name matches exactly, e.g. InsufficientBalance.", config: "{ \"name\": \"InsufficientBalance\" }" },
        { term: "Reverts with error arguments", text: "The custom error name matches and a subset of its decoded arguments compare equal — bigint-safe.", config: "{ \"name\": \"InsufficientBalance\", \"args\": { \"balance\": \"500\" } }" },
        { term: "Revert reason mentions", text: "Substring match against the human-readable revert reason, case-insensitive by default." },
      ],
    },
    {
      id: "family-events",
      title: "Event assertions",
      paragraphs: [
        "Evaluated against the decoded logs of a mined write transaction. Simulation does not mine the transaction, so event assertions require write mode; logs no registered ABI could decode never satisfy a name match.",
      ],
      items: [
        { term: "Event is emitted / is not emitted", text: "Presence or absence by event name.", config: "{ \"name\": \"Transfer\" }" },
        { term: "Event emitted N times", text: "Exact occurrence count for a name." },
        { term: "Event argument equals", text: "A named argument of the Nth matching event compares equal — addresses checksum-insensitively, integers decimal-aware.", config: "{ \"name\": \"Transfer\", \"arg\": \"value\", \"value\": \"1000\", \"occurrence\": 0 }" },
        { term: "Events emitted in order", text: "The emitted names contain the configured sequence as an ordered subsequence." },
      ],
    },
    {
      id: "family-state-delta",
      title: "State delta assertions",
      paragraphs: [
        "Observes a value before and after the tested call: either a zero-input view function on the same contract, or an address's native balance. Direction assertions compare the two observations; exact-delta asserts the precise signed change at arbitrary precision.",
      ],
      items: [
        { term: "State changes direction", text: "The observed value increases, decreases, stays unchanged, or changes.", config: "{ \"target\": { \"kind\": \"return-value\", \"signature\": \"totalSupply()\" }, \"direction\": \"unchanged\" }" },
        { term: "State changes by exact amount", text: "The signed delta equals the expected decimal exactly, e.g. \"-0.5\".", config: "{ \"target\": { \"kind\": \"native-balance\", \"address\": \"0x…\" }, \"delta\": \"-1000\" }" },
      ],
    },
    {
      id: "family-gas-receipt",
      title: "Gas and receipt assertions",
      items: [
        { term: "Gas under budget", text: "The measured gas — estimate for simulations, receipt gas for writes — is strictly under the budget, matching response-time-under semantics.", config: "{ \"max\": \"100000\" }" },
        { term: "Receipt status", text: "The mined transaction succeeded or reverted, as configured." },
        { term: "Minimum confirmations", text: "The receipt reached at least N confirmations." },
        { term: "Receipt log count", text: "The receipt carries between min and max logs." },
      ],
    },
    {
      id: "family-abi-shape",
      title: "ABI shape assertions",
      paragraphs: [
        "Static checks evaluated against the registered ABI — no RPC call, so they pass or fail identically in every environment.",
      ],
      items: [
        { term: "Function exists", text: "The canonical signature is declared in the ABI.", config: "{ \"signature\": \"transfer(address,uint256)\" }" },
        { term: "Function mutability", text: "The function is view, pure, nonpayable, or payable as expected." },
        { term: "Function selector", text: "The keccak selector computed from the signature matches — catches a signature that does not match the deployed interface.", example: "transfer(address,uint256) → 0xa9059cbb" },
      ],
    },
    {
      id: "invariants",
      title: "Invariants",
      paragraphs: [
        "An invariant is a property that must hold after every step of a run — “total supply never decreases”, “paused stays false”, “the treasury balance never exceeds its cap”. It is the idea worth borrowing from Foundry and Echidna, and it works entirely from the ABI: each invariant reads a zero-input view function between steps and compares the result.",
        "Invariants are checked after every executed case, so a break is attributed to the step that caused it rather than to the run as a whole. Violations appear as assertion results on that step, labelled “Invariant: …”, and fail it.",
      ],
      items: [
        { term: "Never decreases / never increases", text: "Compared against the previous step, so any single regression is caught the moment it happens." },
        { term: "Never changes", text: "Compared against the value read before the first step, so drift and a later return to the original value are both reported correctly." },
        { term: "Stays at most / at least", text: "Compared against a fixed number you supply.", example: "totalSupply() ≤ 1000000" },
        { term: "Stays true / stays false", text: "For boolean views such as paused() or initialized()." },
      ],
      steps: [
        "Open a contract's Tests tab and use the Invariants panel below the case list.",
        "Choose a zero-input view function as the probe, pick the rule, and add it.",
        "Run the tests. Every step's result now carries the invariant outcome alongside its own assertions.",
      ],
      note: "Probes must be view or pure. A probe pointing at a state-changing function fails loudly rather than executing it, and a probe whose function has left the ABI reports that instead of passing silently.",
    },
    {
      id: "hybrid-workflows",
      title: "Backend and chain in one workflow",
      paragraphs: [
        "A workflow step can be an HTTP call, a contract call, or a bounded poll. All three share one variable scope and one report, which is what makes the seam testable: ask the backend for a signature, submit it on chain, then check the backend reflects what happened.",
        "Values move between the domains as ordinary runtime variables. A token id decoded from a write's event, or an address returned by a read, becomes a variable a later request can template in exactly like one extracted from a JSON body.",
      ],
      items: [
        { term: "Return value", text: "Extracts the decoded result, optionally by path.", config: "{ \"kind\": \"contract-return\", \"path\": \"owner\" }" },
        { term: "Event argument", text: "Extracts a named argument from an emitted event. Only write mode mines a transaction, so a simulation says so rather than reporting an empty result.", config: "{ \"kind\": \"contract-event\", \"name\": \"Minted\", \"arg\": \"tokenId\" }" },
        { term: "Receipt field", text: "Extracts status, gas used, or confirmations from a mined receipt." },
      ],
      note: "Chain values are normalised before they become variables, so a 256-bit number reaches a later request as an exact decimal string rather than losing precision.",
    },
    {
      id: "eventual-consistency",
      title: "Waiting for the chain to settle",
      paragraphs: [
        "Chain state settles asynchronously, so a backend that indexes an event is not immediately consistent with it. A poll step repeats a case until its assertions pass or its budget is spent — bounded and explicit, rather than a sleep that is always either too short or too slow.",
        "The attempt count is recorded on the result, and a step that never settles fails with how long it waited instead of timing out anonymously.",
      ],
      items: [
        { term: "timeoutMs", text: "Total budget for the step. The step fails when it elapses." },
        { term: "intervalMs", text: "Delay between attempts. The next attempt is skipped when it would overrun the budget." },
        { term: "Confirmations", text: "For the chain side, a contract case's receipt assertions decide how many confirmations the write waits for." },
      ],
    },
    {
      id: "running",
      title: "Run contract tests",
      paragraphs: [
        "The Run bar above the case list executes every enabled case in order and reports into one run summary — the same report model as backend runs. Disabled cases and cases skipped by the safety rules are listed with their reason, never silently dropped.",
        "What each mode produces: a read returns the decoded value. A simulation adds a gas estimate. A write adds the transaction hash, the receipt, decoded events, and the gas used — event and receipt assertions can only evaluate in write mode, because simulation never mines the transaction.",
      ],
      steps: [
        "Keep write cases in the list — they skip with “write opt-in” until you allow them.",
        "Enable “Allow real transactions” for one run when you intend to write. The persistent warning stays visible while it is on.",
        "Approve each transaction in your wallet. Rejecting one cancels the run rather than guessing at your intent.",
      ],
      note: "Simulate before send, always: a write case first runs as a simulation, and a reverting simulation is never sent to your wallet. Impersonated callers can read and simulate but cannot send — writes go through the connected wallet only.",
    },
    {
      id: "rpc-target",
      title: "RPC target",
      paragraphs: [
        "Runs execute against the chain's default public RPC. The RPC control in the Run bar overrides it per contract — point at a local fork (anvil, hardhat) or a virtual-network URL to run writes without touching mainnet state.",
        "The override is stored locally in your browser. Reports record only the RPC host, never the full URL, because RPC endpoints often carry API keys in their paths.",
      ],
    },
    {
      id: "limits",
      title: "What this does not do",
      paragraphs: [
        "There is no Solidity source analysis, compilation, coverage instrumentation, or symbolic execution — for those, use Foundry, Slither, Echidna, or Halmos and treat this product as the black-box layer on top.",
        "Current limits: state-delta observations require the latest block (a pinned historical block can never show a delta); gas estimates are taken at the latest block; contract runs are not yet persisted beside backend run history; and impersonated accounts cannot send real transactions — write mode uses the connected wallet.",
      ],
    },
  ],
};

/** Every assertion kind documented above — kept in sync with the editor catalogue by test. */
export const CONTRACT_ASSERTION_DOC_KINDS = [
  "return-equals",
  "return-in",
  "return-type",
  "return-numeric-gt",
  "return-numeric-gte",
  "return-numeric-lt",
  "return-numeric-lte",
  "return-numeric-between",
  "reverts",
  "does-not-revert",
  "revert-error-name",
  "revert-error-args",
  "revert-reason-contains",
  "event-emitted",
  "event-absent",
  "event-count",
  "event-arg-equals",
  "event-sequence",
  "state-delta-direction",
  "state-delta-equals",
  "gas-under",
  "receipt-status",
  "receipt-confirmations-min",
  "receipt-log-count",
  "abi-function-exists",
  "abi-function-mutability",
  "abi-function-selector",
] as const;
