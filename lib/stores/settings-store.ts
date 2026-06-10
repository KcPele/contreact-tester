import { create } from "zustand";
import { persist } from "zustand/middleware";

type SettingsState = {
  /**
   * Multi-wallet mode: connect several browser wallets at once and switch
   * the active one — e.g. authenticate SIWE as the admin wallet, then
   * execute contract writes as a test-user wallet without reconnecting.
   */
  multiWallet: boolean;
  setMultiWallet: (enabled: boolean) => void;
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      multiWallet: false,
      setMultiWallet: (multiWallet) => set({ multiWallet }),
    }),
    { name: "ct-settings" }
  )
);
