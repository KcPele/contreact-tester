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
      id: "limits",
      title: "What this does not do",
      paragraphs: [
        "There is no Solidity source analysis, compilation, coverage instrumentation, or symbolic execution — for those, use Foundry, Slither, Echidna, or Halmos and treat this product as the black-box layer on top.",
        "Assertion editing and run execution arrive with the following contract-testing milestones; a saved case already carries everything a run needs, and this page grows as each capability lands.",
      ],
    },
  ],
};
