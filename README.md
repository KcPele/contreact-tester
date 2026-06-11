# Contract Tester

An internal workbench for backend and smart-contract developers to test
backend-generated signatures against deployed contracts — before anything is
handed to the frontend.

Paste an ABI and get an Etherscan-style interaction page. Sign in to your
backend, hit Play on a signature endpoint, drag the response fields
(`signature`, `v`, `r`, `s`, `deadline`, …) straight onto the contract's
write inputs, and send the transaction. Cross-contract flows (read a nonce
from a vault, feed it to the backend, write to a manager) run in floating
panels on one screen.

Verified end-to-end against a real flow: SIWE auth → `getUserNonce` from the
vault → signature endpoint (`generate-deposit-on-behalf`) → confirmed
`depositOnBehalf` on Base Sepolia.

## Quick start

```bash
pnpm install
pnpm dev          # http://localhost:3000
```

No environment variables required. Wallets connect via browser extensions
(MetaMask, Rabby, …) — every installed wallet is discovered automatically.

### Docker

```bash
docker compose up -d        # serves on port 3000
# or
docker build -t contract-tester .
docker run -p 3000:3000 contract-tester
```

## How it works

Full guide lives in the app at **/docs**. The short version:

1. **Register contracts** (Workbench → Add Contract): name, address, chain
   (BNB Smart Chain or Base Sepolia), ABI JSON. Unlimited contracts; every
   function renders typed, validated inputs — tuples, arrays, payable value,
   a ×10ⁿ Scale helper for token amounts, gas estimation, calldata copy.
2. **Connect the backend** (right panel): base URL + an auth flow. Both
   SIWE-style wallet auth and email/password are editable **step chains** —
   add/reorder steps, placeholder-aware bodies (`{{wallet}}`, `{{chainId}}`,
   `{{fingerprint}}`, `{{step1.data.nonce}}`), custom headers, configurable
   token path. The bearer token attaches to every endpoint call.
3. **Add endpoints** and hit **Play**. Bodies support the same placeholders
   and render as droppable fields; responses become draggable field trees.
   All HTTP goes through a local proxy route — no CORS setup, and big
   numbers (uint256) are parsed losslessly.
4. **Drag values anywhere**: endpoint responses, read results, contract
   state, tx hashes, decoded event args → contract inputs or endpoint body
   fields. Drops create live bindings — re-running the source refreshes
   every bound value.
5. **Floating panels**: open other contracts beside the one you're testing;
   pop out the State/Read/Write cards, individual endpoints, or the whole
   backend panel. Drag, resize, minimize to the taskbar; layout persists.
6. **Debug tools** (wrench menu): signature recovery debugger, calldata
   decoder (against all registered ABIs), exportable activity log, and
   workspace export/import (share contracts + endpoints + auth config —
   token excluded) plus custom RPC per chain.

## Stack

Next.js 16 (App Router) · React 19 · wagmi v2 + viem + ConnectKit ·
zustand (persisted) · @dnd-kit · react-rnd · lossless-json · Tailwind v4 +
shadcn/ui · zod.

> **Note:** wagmi/viem are pinned to v2 (ConnectKit requires wagmi 2.x), and
> `packageManager` is pinned to pnpm 10 (pnpm 11's release-age policy breaks
> Docker installs of recently published packages).

## Development

```bash
pnpm dev          # dev server (Turbopack)
pnpm lint         # eslint
pnpm build        # production build (standalone output for Docker)
```

Everything you configure is stored in your browser's localStorage — nothing
leaves your machine except the requests you fire.
