"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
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
import { LocalPanel } from "@/components/panels/local-panel";
import {
  useEndpointsStore,
  type HttpMethod,
} from "@/lib/stores/endpoints-store";

const METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

/**
 * Add/edit endpoint — a portaled draggable panel whose open/editing state
 * lives in the endpoints store, so it survives backend dock/float toggles
 * and moves independently of every other panel.
 */
export function EndpointFormPanel() {
  const editingId = useEndpointsStore((s) => s.editingId);
  const endpoint = useEndpointsStore((s) =>
    s.editingId ? s.endpoints.find((e) => e.id === s.editingId) : undefined
  );
  const closeForm = useEndpointsStore((s) => s.closeForm);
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
    if (editingId && endpoint) {
      updateEndpoint(editingId, config);
    } else {
      addEndpoint(config);
    }
    closeForm();
  }

  return (
    <LocalPanel
      title={endpoint ? `Edit — ${endpoint.name}` : "Add endpoint"}
      onClose={closeForm}
      defaultWidth={480}
      defaultHeight={560}
    >
      <FieldGroup>
        <FieldDescription>
          Relative paths are resolved against the backend base URL.
        </FieldDescription>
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
              className="min-h-32 font-mono text-xs"
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
            <FieldDescription>
              After saving, the body renders as droppable fields on the
              endpoint card.
            </FieldDescription>
          </Field>
        ) : null}

        {error ? (
          <Field data-invalid>
            <FieldError>{error}</FieldError>
          </Field>
        ) : null}

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={closeForm}>
            Cancel
          </Button>
          <Button onClick={save}>{endpoint ? "Save" : "Add endpoint"}</Button>
        </div>
      </FieldGroup>
    </LocalPanel>
  );
}
