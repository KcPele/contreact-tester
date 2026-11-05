"use client";

import { useState } from "react";
import { DndContext, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { Plus, Server, ShieldCheck, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useAuthStore, type BackendProfile } from "@/lib/stores/auth-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { PanelHost } from "@/modules/panels/panel-host";
import { BackendDetail } from "./backend-detail";

/**
 * Backends workspace: every backend profile in one place — add, configure
 * auth, and manage each backend's endpoints. Wrapped in a DndContext + a
 * PanelHost so the reused endpoint list, Add/Edit form panel, and endpoint
 * pop-outs behave exactly as they do on a contract page.
 */
export function BackendsView() {
  const profiles = useAuthStore((s) => s.profiles);
  const defaultProfileId = useAuthStore((s) => s.defaultProfileId);
  const createProfile = useAuthStore((s) => s.createProfile);
  const removeProfile = useAuthStore((s) => s.removeProfile);
  const endpoints = useEndpointsStore((s) => s.endpoints);
  const removeEndpoint = useEndpointsStore((s) => s.removeEndpoint);

  const profileList = Object.values(profiles);
  const [selectedId, setSelectedId] = useState<string>(defaultProfileId);
  const [deleteTarget, setDeleteTarget] = useState<BackendProfile | null>(null);
  const selected = profiles[selectedId] ? selectedId : defaultProfileId;

  // Drags have no drop targets here — a bare context just satisfies the
  // draggable leaves rendered inside endpoint response trees.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } })
  );

  function addBackend() {
    const id = createProfile(`Backend ${profileList.length + 1}`);
    setSelectedId(id);
  }

  function endpointsOf(profileId: string) {
    return endpoints.filter(
      (e) => (e.backendId ?? defaultProfileId) === profileId
    );
  }

  function confirmDelete() {
    if (!deleteTarget) return;
    // Remove the backend's own endpoints first so none are left orphaned
    // (their backendId would point at a profile that no longer exists).
    for (const endpoint of endpointsOf(deleteTarget.id)) {
      removeEndpoint(endpoint.id);
    }
    removeProfile(deleteTarget.id);
    if (selectedId === deleteTarget.id) setSelectedId(defaultProfileId);
    toast.success(`Deleted ${deleteTarget.name}`);
    setDeleteTarget(null);
  }

  return (
    <DndContext sensors={sensors}>
      <div className="mx-auto max-w-screen-2xl px-8 py-10">
        <div className="flex items-center justify-between border-b pb-6">
          <div className="flex flex-col gap-1">
            <h1 className="font-heading text-4xl font-semibold">Backends</h1>
            <p className="text-sm text-muted-foreground">
              Every backend you&apos;ve configured, with its auth flow and
              endpoints. Assign them to contracts from a contract&apos;s
              backend panel.
            </p>
          </div>
          <Button onClick={addBackend}>
            <Plus data-icon="inline-start" />
            Add backend
          </Button>
        </div>

        <div className="grid grid-cols-1 items-start gap-8 pt-8 lg:grid-cols-[minmax(240px,300px)_minmax(0,1fr)]">
          <aside className="flex flex-col gap-2 self-start lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
            {profileList.map((profile) => {
              const count = endpointsOf(profile.id).length;
              return (
                <div
                  key={profile.id}
                  className={cn(
                    "group flex items-stretch rounded-lg border transition-colors",
                    profile.id === selected
                      ? "border-brass bg-brass/5"
                      : "hover:bg-muted/50"
                  )}
                >
                  <button
                    onClick={() => setSelectedId(profile.id)}
                    className="flex min-w-0 flex-1 flex-col gap-1 px-3 py-2.5 text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Server className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate text-sm font-medium">
                          {profile.name}
                        </span>
                      </span>
                      {profile.tokenExpired ? (
                        <ShieldAlert className="size-3.5 shrink-0 text-warning" />
                      ) : profile.token ? (
                        <ShieldCheck className="size-3.5 shrink-0 text-success" />
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2 pl-5">
                      <span className="truncate text-xs text-muted-foreground">
                        {profile.baseUrl || "no base URL"}
                      </span>
                      <Badge
                        variant="outline"
                        className="ml-auto shrink-0 text-[10px]"
                      >
                        {count} {count === 1 ? "endpoint" : "endpoints"}
                      </Badge>
                    </div>
                  </button>
                  {profileList.length > 1 ? (
                    <button
                      onClick={() => setDeleteTarget(profile)}
                      aria-label={`Delete ${profile.name}`}
                      title={`Delete ${profile.name}`}
                      className="flex items-center border-l px-2.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-destructive focus-visible:opacity-100"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  ) : null}
                </div>
              );
            })}
          </aside>

          <BackendDetail profileId={selected} />
        </div>
      </div>

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-heading">Delete backend</DialogTitle>
            <DialogDescription>
              {deleteTarget ? (
                <>
                  Delete <span className="font-medium">{deleteTarget.name}</span>
                  ? This also removes its{" "}
                  {endpointsOf(deleteTarget.id).length}{" "}
                  {endpointsOf(deleteTarget.id).length === 1
                    ? "endpoint"
                    : "endpoints"}
                  . Any contract assigned to it falls back to your default
                  backend. This cannot be undone.
                </>
              ) : null}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDelete}>
              <Trash2 data-icon="inline-start" />
              Delete backend
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PanelHost />
    </DndContext>
  );
}
