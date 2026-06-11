"use client";

import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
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
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CHAINS, SUPPORTED_CHAIN_IDS } from "@/lib/chains";
import { useSettingsStore } from "@/lib/stores/settings-store";
import {
  downloadWorkspace,
  importWorkspace,
  parseWorkspace,
  type Workspace,
} from "@/lib/workspace";

/** Share your setup with the team + per-chain custom RPC settings. */
export function WorkspaceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Workspace | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const rpcUrls = useSettingsStore((s) => s.rpcUrls);
  const setRpcUrl = useSettingsStore((s) => s.setRpcUrl);

  async function handleFile(file: File) {
    const parsed = parseWorkspace(await file.text());
    if (!parsed.ok) {
      toast.error(parsed.error);
      return;
    }
    setPending(parsed.workspace);
  }

  function applyImport() {
    if (!pending) return;
    importWorkspace(pending, mode);
    toast.success(
      `Imported ${pending.contracts.length} contracts and ${pending.endpoints.length} endpoints (${mode}).`
    );
    setPending(null);
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setPending(null);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">Workspace</DialogTitle>
          <DialogDescription>
            Share contracts, endpoints and auth config with the team — the
            bearer token is never exported.
          </DialogDescription>
        </DialogHeader>

        <FieldGroup>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={downloadWorkspace}>
              <Download data-icon="inline-start" />
              Export JSON
            </Button>
            <Button
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload data-icon="inline-start" />
              Import JSON
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
                e.target.value = "";
              }}
            />
          </div>

          {pending ? (
            <div className="flex flex-col gap-3 rounded-md border bg-muted p-3">
              <p className="text-sm">
                File contains <strong>{pending.contracts.length}</strong>{" "}
                contracts and <strong>{pending.endpoints.length}</strong>{" "}
                endpoints (exported{" "}
                {new Date(pending.exportedAt).toLocaleString()}).
              </p>
              <Select
                value={mode}
                onValueChange={(v) => setMode(v as typeof mode)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="merge">
                      Merge — keep mine, upsert incoming
                    </SelectItem>
                    <SelectItem value="replace">
                      Replace — overwrite my contracts &amp; endpoints
                    </SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <Separator />

          <div className="flex flex-col gap-3">
            <span className="text-sm font-medium">Custom RPC (optional)</span>
            {SUPPORTED_CHAIN_IDS.map((chainId) => (
              <Field key={chainId}>
                <FieldLabel htmlFor={`rpc-${chainId}`}>
                  {CHAINS[chainId].label}
                </FieldLabel>
                <Input
                  id={`rpc-${chainId}`}
                  placeholder="https://… (empty = chain default)"
                  className="font-mono text-xs"
                  value={rpcUrls[chainId] ?? ""}
                  onChange={(e) => setRpcUrl(chainId, e.target.value)}
                />
              </Field>
            ))}
            <FieldDescription>
              Useful when public RPCs rate-limit your reads.
            </FieldDescription>
          </div>
        </FieldGroup>

        {pending ? (
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPending(null)}>
              Cancel import
            </Button>
            <Button onClick={applyImport}>
              Apply {mode === "merge" ? "merge" : "replace"}
            </Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
