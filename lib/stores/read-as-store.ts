import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Whether contract reads are sent with the connected wallet as `from`, so
 * `msg.sender`-dependent getters (roles, per-user views like getTimingInfo)
 * reflect the connected user — the same behavior as Etherscan's
 * "Connect to Web3". Off falls back to the anonymous `address(0)` view.
 *
 * On (the default) also forces reads onto individual eth_calls instead of
 * Multicall3, because a multicall runs each getter with the Multicall3
 * contract as `msg.sender`, not the user.
 */
type ReadAsState = {
  callAsWallet: boolean;
  setCallAsWallet: (enabled: boolean) => void;
};

export const useReadAsStore = create<ReadAsState>()(
  persist(
    (set) => ({
      callAsWallet: true,
      setCallAsWallet: (callAsWallet) => set({ callAsWallet }),
    }),
    { name: "ct-read-as" }
  )
);
