import { createJSONStorage, type StateStorage } from "zustand/middleware";
import { toast } from "sonner";

const QUOTA_TOAST_ID = "ct-storage-quota";

const guardedStorage: StateStorage = {
  getItem: (name) => localStorage.getItem(name),
  setItem: (name, value) => {
    try {
      localStorage.setItem(name, value);
    } catch {
      toast.error(
        "Browser storage is full — remove a contract or export your workspace.",
        { id: QUOTA_TOAST_ID }
      );
    }
  },
  removeItem: (name) => localStorage.removeItem(name),
};

/** localStorage-backed zustand storage that survives quota errors. */
export function safeJSONStorage() {
  return createJSONStorage(() => guardedStorage);
}
