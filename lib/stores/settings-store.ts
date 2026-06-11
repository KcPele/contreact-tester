import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SupportedChainId } from "@/lib/chains";

type SettingsState = {
  /**
   * Multi-wallet mode: connect several browser wallets at once and switch
   * the active one — e.g. authenticate SIWE as the admin wallet, then
   * execute contract writes as a test-user wallet without reconnecting.
   */
  multiWallet: boolean;
  setMultiWallet: (enabled: boolean) => void;
  /** Custom RPC URL per chain — empty/undefined uses the chain default. */
  rpcUrls: Partial<Record<SupportedChainId, string>>;
  setRpcUrl: (chainId: SupportedChainId, url: string) => void;
  setRpcUrls: (urls: Partial<Record<SupportedChainId, string>>) => void;
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      multiWallet: false,
      setMultiWallet: (multiWallet) => set({ multiWallet }),
      rpcUrls: {},
      setRpcUrl: (chainId, url) =>
        set((s) => ({
          rpcUrls: { ...s.rpcUrls, [chainId]: url.trim() },
        })),
      setRpcUrls: (rpcUrls) => set({ rpcUrls }),
    }),
    { name: "ct-settings" }
  )
);
