"use client";

import { useState } from "react";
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
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useEndpointsStore,
  type EndpointConfig,
  type HttpMethod,
} from "@/lib/stores/endpoints-store";

const METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

export function EndpointFormDialog({
  open,
  onOpenChange,
  endpoint,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** When set, the dialog edits this endpoint instead of creating one. */
  endpoint?: EndpointConfig;
}) {
  const addEndpoint = useEndpointsStore((s) => s.addEndpoint);
  const updateEndpoint = useEndpointsStore((s) => s.updateEndpoint);

  const [name, setName] = useState(endpoint?.name ?? "");
  const [method, setMethod] = useState<HttpMethod>(endpoint?.method ?? "POST");
  const [url, setUrl] = useState(endpoint?.url ?? "");
  const [body, setBody] = useState(endpoint?.body ?? "");
  const [error, setError] = useState<string | null>(null);

  function save() {
    if (!name.trim()) return setError("Give the endpoint a name.");
    if (!url.trim()) return setError("Enter a URL or /path.");
    if (method !== "GET" && body.trim()) {
      try {
        JSON.parse(body);
      } catch {
        return setError("Body must be valid JSON.");
      }
    }
    const config = { name: name.trim(), method, url: url.trim(), body };
    if (endpoint) {
      updateEndpoint(endpoint.id, config);
    } else {
      addEndpoint(config);
    }
    setError(null);
    onOpenChange(false);
    if (!endpoint) {
      setName("");
      setMethod("POST");
      setUrl("");
      setBody("");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            {endpoint ? "Edit endpoint" : "Add endpoint"}
          </DialogTitle>
          <DialogDescription>
            Relative paths are resolved against the backend base URL.
          </DialogDescription>
        </DialogHeader>

        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="ep-name">Name</FieldLabel>
            <Input
              id="ep-name"
              placeholder="Generate deposit signature"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>

          <div className="grid grid-cols-[7rem_1fr] gap-3">
            <Field>
              <FieldLabel htmlFor="ep-method">Method</FieldLabel>
              <Select
                value={method}
                onValueChange={(v) => setMethod(v as HttpMethod)}
              >
                <SelectTrigger id="ep-method" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {METHODS.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="ep-url">URL or path</FieldLabel>
              <Input
                id="ep-url"
                placeholder="/treasury/signature/generate"
                className="font-mono text-xs"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </Field>
          </div>

          {method !== "GET" ? (
            <Field>
              <FieldLabel htmlFor="ep-body">JSON body</FieldLabel>
              <Textarea
                id="ep-body"
                placeholder='{"chainId": 84532, "amount": "1000"}'
                className="min-h-28 font-mono text-xs"
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
              <FieldDescription>
                Sent as-is — edit between plays to tweak parameters.
              </FieldDescription>
            </Field>
          ) : null}

          {error ? (
            <Field data-invalid>
              <FieldError>{error}</FieldError>
            </Field>
          ) : null}
        </FieldGroup>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save}>{endpoint ? "Save" : "Add endpoint"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
