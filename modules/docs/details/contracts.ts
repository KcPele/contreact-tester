import type { DocDetail } from "../detail-types";

export const CONTRACT_INTERACTIONS_DETAIL: DocDetail = {
  slug: "contract-interactions",
  overviewSectionId: "contract-pages",
  title: "Read and write smart contracts",
  description: "Configure ABI-derived inputs, query contract state, simulate writes, estimate gas, and inspect receipts and decoded events.",
  intro: [
    "Contract pages are generated from the registered ABI and deployed address. Read and Write tabs preserve the ABI's exact function signatures, including overloads, tuples, fixed arrays, dynamic arrays, bytes, integers, booleans, and addresses.",
  ],
  sections: [
    {
      id: "inputs",
      title: "Configure typed inputs",
      items: [
        { term: "Addresses", text: "Must be valid EVM addresses. Dragged values are validated again before execution." },
        { term: "Integers", text: "Respect signedness and the ABI bit width. Large values remain decimal strings until encoded so precision is not lost." },
        { term: "Bytes", text: "Require hexadecimal input and enforce fixed byte length when the ABI specifies bytes1 through bytes32." },
        { term: "Tuples", text: "Render as grouped named or positional members, including nested tuple structures." },
        { term: "Arrays", text: "Use add/remove rows for dynamic arrays. Fixed arrays enforce their ABI length." },
        { term: "Bindings", text: "A dropped endpoint or contract value creates a live source reference and is revalidated against the target ABI type." },
      ],
    },
    {
      id: "reads",
      title: "Query read functions",
      steps: [
        "Connect to the intended chain and confirm the deployed address.",
        "Enter any required arguments or drop compatible values into the fields.",
        "Choose Query and inspect the decoded result.",
        "Drag the full result or nested values into another contract input or endpoint body.",
      ],
      note: "Zero-input getters are refreshed into Contract state automatically. Manual Query remains useful when a getter takes arguments or you need fresh evidence on demand.",
    },
    {
      id: "writes",
      title: "Simulate and send writes",
      paragraphs: [
        "Write executes a simulation before asking the wallet to submit the transaction. A failed simulation surfaces the revert when available and prevents an avoidable wallet submission. A successful write waits for the receipt and decodes matching ABI events.",
      ],
      steps: [
        "Confirm the active wallet, chain, contract address, payable value, and every input.",
        "Use Estimate gas when you want a pre-flight unit and gas-price estimate.",
        "Choose Write, review the wallet request, and approve it in the wallet.",
        "Inspect the transaction hash, confirmation status, receipt, and decoded event arguments.",
      ],
    },
    {
      id: "calldata",
      title: "Copy and inspect calldata",
      paragraphs: [
        "Copy calldata ABI-encodes the current function and inputs without sending a transaction. Use it for multisig proposals, external simulations, support tickets, or comparison with another client. The Signature debugger and Calldata decoder in Debug tools help investigate signatures and unknown transaction input.",
      ],
    },
  ],
};
