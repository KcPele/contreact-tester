"use client";

import { useEffect, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useContractsStore } from "@/lib/stores/contracts-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useBindingsStore } from "@/lib/stores/bindings-store";
import { useSettingsStore } from "@/lib/stores/settings-store";
import { usePanelsStore } from "@/lib/stores/panels-store";
import { checkAuth } from "@/lib/stores/sync/is-logged-in";
import { syncHeaders } from "@/lib/stores/sync/client-id";

const DISMISSED_KEY = "ct-migrate-dismissed";

/**
 * Offers to push a guest's local workspace to the team account — shown only
 * when signed in, local data exists, and the server workspace is empty.
 */
export function MigrateDialog() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    async function decide() {
      if (sessionStorage.getItem(DISMISSED_KEY)) return;
      const { loggedIn } = await checkAuth();
      if (!loggedIn) return;

      const hasLocalData =
        useContractsStore.getState().contracts.length > 0 ||
        useEndpointsStore.getState().endpoints.length > 0;
      if (!hasLocalData) return;

      // Don't offer if the team already has server data — hydration wins.
      try {
        const res = await fetch("/api/contracts");
        const data = await res.json();
        if (data.ok && Array.isArray(data.data) && data.data.length > 0) {
          return;
        }
      } catch {
        return;
      }
      setOpen(true);
    }
    decide();
  }, []);

  async function handleMigrate() {
    setBusy(true);
    try {
      for (const contract of useContractsStore.getState().contracts) {
        await fetch("/api/contracts", {
          method: "POST",
          headers: syncHeaders(),
          body: JSON.stringify({
            id: contract.id,
            name: contract.name,
            address: contract.address,
            chainId: contract.chainId,
            abi: contract.abi,
          }),
        });
      }

      for (const endpoint of useEndpointsStore.getState().endpoints) {
        await fetch("/api/endpoints", {
          method: "POST",
          headers: syncHeaders(),
          body: JSON.stringify({
            id: endpoint.id,
            name: endpoint.name,
            method: endpoint.method,
            url: endpoint.url,
            body: endpoint.body,
            backendId: endpoint.backendId ?? null,
          }),
        });
      }

      const auth = useAuthStore.getState();
      const bindings = useBindingsStore.getState();
      const settings = useSettingsStore.getState();
      const panels = usePanelsStore.getState();

      // Tokens never leave the browser — strip them before upload.
      const profilesWithoutTokens = Object.fromEntries(
        Object.entries(
          auth.profiles as Record<string, Record<string, unknown>>
        ).map(([id, profile]) => [
          id,
          { ...profile, token: null, tokenSetAt: null, tokenExpired: false },
        ])
      );

      const res = await fetch("/api/workspace", {
        method: "PATCH",
        headers: syncHeaders(),
        body: JSON.stringify({
          authProfiles: {
            profiles: profilesWithoutTokens,
            defaultProfileId: auth.defaultProfileId,
            assignments: auth.assignments,
          },
          bindings: bindings.bindings,
          arrayCounts: bindings.arrayCounts,
          settings: {
            multiWallet: settings.multiWallet,
            rpcUrls: settings.rpcUrls,
          },
          panels: panels.panels,
        }),
      });
      if (!res.ok) throw new Error("Workspace upload failed");

      toast.success("Workspace imported — your team can see it now.");
      setOpen(false);
    } catch {
      toast.error("Import failed part-way — try again; already-imported items are kept.");
    } finally {
      setBusy(false);
    }
  }

  function handleSkip() {
    sessionStorage.setItem(DISMISSED_KEY, "1");
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : handleSkip())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-heading">
            Import local workspace
          </DialogTitle>
          <DialogDescription>
            We found contracts and endpoints saved in this browser. Import
            them to the server so your team can access them?
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={handleSkip} disabled={busy}>
            Keep local only
          </Button>
          <Button onClick={handleMigrate} disabled={busy}>
            {busy ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <Upload data-icon="inline-start" />
            )}
            Import to server
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
