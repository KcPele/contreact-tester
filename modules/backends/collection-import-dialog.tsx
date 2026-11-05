"use client";

import { useState } from "react";
import { AlertTriangle, FileInput } from "lucide-react";
import { TextSourceField } from "@/components/shared/text-source-field";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { CollectionImportList } from "./collection-import-list";
import { useCollectionImport } from "./hooks/use-collection-import";

/** Import endpoints (and status tests) from a Postman collection or a HAR recording. */
export function CollectionImportDialog({ profileId }: { profileId: string }) {
  const [open, setOpen] = useState(false);
  const state = useCollectionImport(profileId, () => setOpen(false));
  const collection = state.collection;

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <FileInput data-icon="inline-start" />
        Postman / HAR
      </Button>
      <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) state.reset(); }}>
        <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="font-heading">Import Postman or HAR</DialogTitle>
            <DialogDescription>
              {collection
                ? `${collection.title} · ${collection.requests.length} request(s) for ${state.profileName}`
                : "Postman collection v2.0/v2.1 export, or a HAR saved from your browser's DevTools Network tab. Credentials are never imported."}
            </DialogDescription>
          </DialogHeader>

          {!collection ? (
            <div className="flex min-h-0 flex-col gap-3 overflow-auto">
              <TextSourceField source={state.source} accept=".json,.har,application/json" label="Choose a .postman_collection.json or .har file" placeholder='{"info":{"schema":"…collection/v2.1.0…"},"item":[…]}' />
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
              {collection.warnings.length ? (
                <Alert>
                  <AlertTriangle />
                  <AlertTitle>Import notes</AlertTitle>
                  <AlertDescription>{collection.warnings.join(" ")}</AlertDescription>
                </Alert>
              ) : null}
              {collection.suggestedBaseUrl && collection.suggestedBaseUrl !== state.profileBaseUrl ? (
                <label className="flex items-center gap-2 text-sm">
                  <Switch size="sm" checked={state.applyBaseUrl} onCheckedChange={state.setApplyBaseUrl} aria-label="Use suggested base URL" />
                  Set the backend base URL to <code className="font-mono text-xs">{collection.suggestedBaseUrl}</code>
                </label>
              ) : null}
              <label className="flex items-center gap-2 text-sm">
                <Switch size="sm" checked={state.createTests} onCheckedChange={state.setCreateTests} aria-label="Create status tests" />
                Create status tests from recorded responses ({state.testable} available) and group them in a suite
              </label>
              <CollectionImportList state={state} />
            </div>
          )}

          <DialogFooter>
            {collection ? (
              <>
                <Button variant="outline" onClick={state.reset}>Choose another file</Button>
                <Button onClick={state.apply} disabled={state.selected.size === 0}>Import {state.selected.size} endpoint(s)</Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button onClick={state.preview} disabled={!state.source.text.trim()}>Preview</Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
