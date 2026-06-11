export type DocSection = {
  id: string;
  title: string;
  paragraphs: string[];
  bullets?: { term: string; text: string }[];
  code?: string;
};

export const DOC_SECTIONS: DocSection[] = [
  {
    id: "getting-started",
    title: "Getting started",
    paragraphs: [
      "Contract Tester generates an Etherscan-style interaction page from any contract ABI, and wires your backend's signature endpoints straight into write calls. Open the Workbench, click Add Contract, and paste a name, the deployed address, the chain, and the full ABI JSON array. Generate takes you to the contract page.",
      "Everything you configure — contracts, endpoints, auth settings, panel layout, drag bindings — persists in your browser. Nothing leaves your machine except the requests you fire.",
    ],
  },
  {
    id: "contract-pages",
    title: "Contract pages",
    paragraphs: [
      "Each contract page splits the ABI into Read and Write tabs. Zero-input getters are called automatically and shown in the Contract state card. Every function renders typed, validated inputs derived from the ABI — addresses, integers with range checks, bytes with length checks, booleans, tuples as grouped fieldsets, and arrays as add/remove rows.",
    ],
    bullets: [
      {
        term: "Query",
        text: "calls a read function; the result becomes a draggable value.",
      },
      {
        term: "Write",
        text: "simulates first, then sends through your wallet and waits for the receipt. Decoded event logs appear under the confirmation.",
      },
      {
        term: "Estimate gas",
        text: "fetches gas units and current gas price; reverts surface their reason — a free pre-flight check.",
      },
      {
        term: "Copy calldata",
        text: "copies the ABI-encoded calldata for the current inputs.",
      },
    ],
  },
  {
    id: "panels",
    title: "Floating panels",
    paragraphs: [
      "Use the Open contract menu on a contract page to open any other registered contract in a floating panel — drag it by its title bar, resize from any edge, minimize it to the bottom taskbar, or close it. The Contract state, Read functions, and Write functions cards each have their own pop-out button, and the Backend panel can be floated or minimized too. Panel layout persists across reloads.",
      "Values drag between everything: a result read in one panel can drop onto an input in another panel, onto the main page, or into an endpoint body.",
    ],
  },
  {
    id: "backend-auth",
    title: "Backend & authentication",
    paragraphs: [
      "Backends are named profiles — a base URL, its auth flows, its token, and its endpoints. Each contract is assigned a profile: pick an existing one from the selector to reuse everything (including the session token), duplicate it as a starting point for a different backend, or create a fresh one. Editing a profile only affects the contracts assigned to it.",
      "Endpoint paths resolve against the profile's base URL. All requests go through a local proxy route, so CORS never gets in the way and the profile's bearer token is attached automatically after sign-in.",
      "Wallet sign-in is a fully editable chain of steps. Each step has a path and a key/value request body; add as many steps as your backend needs, reorder them with the arrows (a step's saved response moves with it), and mark any step to request a wallet signature of a message from its response. The token is read from the last step's response at the configurable token path. Defaults match the qrrent backend's two-step flow.",
      "After a sign-in run, each step shows its last response inline — reference any field in a later step's body with an order-based placeholder.",
    ],
    bullets: [
      {
        term: "{{wallet}}",
        text: "the connected wallet address.",
      },
      {
        term: "{{signature}}",
        text: "the wallet's signature from the most recent signing step.",
      },
      {
        term: "{{chainId}}",
        text: "the connected chain id — sent as a number when the value is exactly this placeholder.",
      },
      {
        term: "{{fingerprint}}",
        text: "a stable per-browser device id, for backends that require one (e.g. x-api-fingerprint).",
      },
      {
        term: "{{step1.data.nonce}}",
        text: "any field from an earlier step's response, by current step order — reordering steps re-points these automatically.",
      },
      {
        term: "Email / password",
        text: "uses the exact same step-chain editor — add OTP or refresh steps, reference earlier responses, and click the token in the last step's response to set the token path.",
      },
    ],
  },
  {
    id: "endpoints",
    title: "Endpoints & Play",
    paragraphs: [
      "Add an endpoint with a method, URL or path, and a JSON body — the form opens as a floating panel you can move anywhere, and its Format button pretty-prints the body (it even fixes unquoted keys and trailing commas). The saved body renders on the card as editable fields — each one is also a drop target. Hitting Play refreshes every bound body field from its source, sends the request, and flattens the JSON response into a draggable field tree.",
      "Big numbers are safe end to end: responses are parsed losslessly, so a uint256 amount or deadline keeps every digit when you drag it.",
      "Endpoint bodies understand the same placeholders as auth chains: {{wallet}}, {{chainId}}, {{fingerprint}}, {{token}}, and {{step2.data.nonce}} — any field from the signed-in auth flow's step responses. They're substituted at send time, so the saved body keeps the template and every Play resolves fresh values. Each endpoint card can also pop out into its own floating panel.",
    ],
  },
  {
    id: "bindings",
    title: "Drag & drop bindings",
    paragraphs: [
      "Dropping a value doesn't just copy it — it creates a live binding. When the source produces fresh data (you re-Play the endpoint, re-Query the read), every bound input and body field updates automatically. Bound fields show a brass chip naming their source; a dashed chip means the source hasn't run this session yet (stale).",
      "Sources: endpoint response fields, read results, contract state values, tx hashes, decoded event args. Targets: any function input, any endpoint body field. Whole arrays can drop onto array parameters to populate rows in one go.",
    ],
  },
  {
    id: "debug-tools",
    title: "Debug tools",
    paragraphs: [
      "The wrench menu in the header opens the toolbox.",
    ],
    bullets: [
      {
        term: "Signature debugger",
        text: "recover the signer from a signature (full hex or v/r/s) plus the message or digest, and compare against an expected address — instantly explains invalid-signature reverts.",
      },
      {
        term: "Calldata decoder",
        text: "paste any calldata and it's decoded against every registered ABI into function name and arguments.",
      },
      {
        term: "Activity log",
        text: "a chronological record of every read, write, Play, auth and gas estimate with payloads, results and timings — exportable as JSON.",
      },
      {
        term: "Workspace",
        text: "export contracts, endpoints and auth config (token excluded) as a JSON file teammates can import; set a custom RPC URL per chain.",
      },
    ],
  },
  {
    id: "multi-wallet",
    title: "Multi-wallet",
    paragraphs: [
      "Enable Multi-wallet mode in the wallet popover to connect several browser wallets at once — sign in to the backend as the admin wallet, then switch the active wallet and execute contract writes as a test user, without disconnecting. Every installed wallet extension is discovered automatically.",
    ],
  },
  {
    id: "deployment",
    title: "Deployment",
    paragraphs: [
      "The repo ships with a multi-stage Dockerfile and compose file. Run `docker compose up -d` and the app serves on port 3000 as a self-contained Next.js standalone build. No environment variables are required.",
    ],
    code: "docker compose up -d\n# or\ndocker build -t contract-tester . && docker run -p 3000:3000 contract-tester",
  },
];
