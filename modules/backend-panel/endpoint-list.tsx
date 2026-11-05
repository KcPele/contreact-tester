"use client";

import { useMemo, useState, type ReactNode } from "react";
import { PictureInPicture2, Plus, Radio, Trash2 } from "lucide-react";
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
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { usePanelsStore } from "@/lib/stores/panels-store";
import { EndpointCard } from "./endpoint-card";
import { EndpointFilterBar } from "./endpoint-filter-bar";
import { useEndpointFilter } from "./hooks/use-endpoint-filter";

export function EndpointList({
  profileId,
  headerAction,
}: {
  profileId: string;
  headerAction?: ReactNode;
}) {
  const defaultProfileId = useAuthStore((s) => s.defaultProfileId);
  const allEndpoints = useEndpointsStore((s) => s.endpoints);
  // Endpoints belong to a backend profile (legacy ones to the default).
  const endpoints = useMemo(
    () =>
      allEndpoints.filter(
        (e) => (e.backendId ?? defaultProfileId) === profileId
      ),
    [allEndpoints, defaultProfileId, profileId]
  );
  const openForm = useEndpointsStore((s) => s.openForm);
  const replaceEndpoints = useEndpointsStore((s) => s.replaceEndpoints);
  const panels = usePanelsStore((s) => s.panels);
  const closePanel = usePanelsStore((s) => s.closePanel);
  const [confirmRemoveAll, setConfirmRemoveAll] = useState(false);
  const filter = useEndpointFilter(endpoints);

  function removeAll() {
    // Drop only this backend's endpoints; keep every other backend's intact.
    replaceEndpoints(
      allEndpoints.filter(
        (e) => (e.backendId ?? defaultProfileId) !== profileId
      )
    );
    toast.success(
      `Removed ${endpoints.length} ${endpoints.length === 1 ? "endpoint" : "endpoints"}`
    );
    setConfirmRemoveAll(false);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-heading text-base font-semibold">
          Endpoints <span className="text-sm font-normal text-muted-foreground">({endpoints.length})</span>
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {headerAction}
          {endpoints.length > 0 ? (
            <Button
              variant="outline"
              size="sm"
              className="text-destructive hover:text-destructive"
              onClick={() => setConfirmRemoveAll(true)}
            >
              <Trash2 data-icon="inline-start" />
              Remove all
            </Button>
          ) : null}
          <Button variant="outline" size="sm" onClick={() => openForm({ backendId: profileId })}>
            <Plus data-icon="inline-start" />
            Add
          </Button>
        </div>
      </div>

      <Dialog open={confirmRemoveAll} onOpenChange={setConfirmRemoveAll}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-heading">Remove all endpoints</DialogTitle>
            <DialogDescription>
              Delete all {endpoints.length}{" "}
              {endpoints.length === 1 ? "endpoint" : "endpoints"} on this
              backend? This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmRemoveAll(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={removeAll}>
              <Trash2 data-icon="inline-start" />
              Remove all
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {endpoints.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center">
          <Radio className="size-5 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Add a backend endpoint, hit Play, then drag response fields onto
            contract inputs.
          </p>
        </div>
      ) : (
        <>
        {endpoints.length > 5 ? (
          <EndpointFilterBar
            query={filter.query}
            onQuery={filter.setQuery}
            method={filter.method}
            onMethod={filter.setMethod}
            shown={filter.visible.length}
            total={endpoints.length}
          />
        ) : null}
        {/* Long imported specs scroll inside the card instead of stretching the page. */}
        <div className="-mx-1 flex max-h-[70vh] flex-col gap-3 overflow-y-auto overscroll-contain px-1 py-1">
        {filter.visible.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No endpoints match this filter.</p>
        ) : null}
        {filter.visible.map((endpoint) => {
          const floating = panels[`endpoint:${endpoint.id}`]?.open ?? false;
          if (floating) {
            return (
              <div
                key={endpoint.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <PictureInPicture2 className="size-3.5 shrink-0 text-muted-foreground" />
                  <Badge
                    variant="outline"
                    className="shrink-0 font-mono text-[10px]"
                  >
                    {endpoint.method}
                  </Badge>
                  <span className="truncate text-sm text-muted-foreground">
                    {endpoint.name} — floating
                  </span>
                </div>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => closePanel(`endpoint:${endpoint.id}`)}
                >
                  Dock back
                </Button>
              </div>
            );
          }
          return <EndpointCard key={endpoint.id} endpoint={endpoint} />;
        })}
        </div>
        </>
      )}
    </div>
  );
}
