"use client";

import { useMemo, useState } from "react";
import { WandSparkles } from "lucide-react";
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
import { parseJsonLossless, stringifyJsonLossless } from "@/lib/json";
import {
  useEndpointsStore,
  type HttpMethod,
} from "@/lib/stores/endpoints-store";
import { methodAllowsBody, type EndpointQueryParam } from "@/lib/endpoints/types";
import { QueryParamsEditor } from "./query-params-editor";

const METHODS: HttpMethod[] = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
];

/**
 * Tolerant JSON repair for hand-typed bodies: quotes bare keys, converts
 * single-quoted strings, strips trailing commas. Returns null if it still
 * doesn't parse.
 */
function repairJson(text: string): string | null {
  const repaired = text
    // 'string' -> "string"
    .replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, '"$1"')
    // {key: -> {"key":
    .replace(/([{,]\s*)([A-Za-z_$][\w$]*)(\s*:)/g, '$1"$2"$3')
    // trailing commas
    .replace(/,(\s*[}\]])/g, "$1");
  try {
    return stringifyJsonLossless(parseJsonLossless(repaired));
  } catch {
    return null;
  }
}

/** Endpoint form fields — rendered inside a floating panel by PanelHost. */
export function EndpointFormFields() {
  const editingId = useEndpointsStore((s) => s.editingId);
  const endpoint = useEndpointsStore((s) =>
    s.editingId ? s.endpoints.find((e) => e.id === s.editingId) : undefined
  );
  const formBackendId = useEndpointsStore((s) => s.formBackendId);
  const closeForm = useEndpointsStore((s) => s.closeForm);
  const addEndpoint = useEndpointsStore((s) => s.addEndpoint);
  const updateEndpoint = useEndpointsStore((s) => s.updateEndpoint);

  const [name, setName] = useState(endpoint?.name ?? "");
  const [method, setMethod] = useState<HttpMethod>(endpoint?.method ?? "POST");
  const [url, setUrl] = useState(endpoint?.url ?? "");
  const [body, setBody] = useState(endpoint?.body ?? "");
  const [queryParams, setQueryParams] = useState<EndpointQueryParam[]>(
    endpoint?.queryParams ?? []
  );
  const [pathValues, setPathValues] = useState<Record<string, string>>(
    endpoint?.pathParams ?? {}
  );
  const [error, setError] = useState<string | null>(null);

  // Path params follow the URL: names come from its {token}s, values persist.
  const pathTokens = useMemo(
    () => [...new Set([...url.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]))],
    [url]
  );

  function formatBody() {
    if (!body.trim()) return;
    try {
      setBody(stringifyJsonLossless(parseJsonLossless(body)));
      setError(null);
    } catch {
      const repaired = repairJson(body);
      if (repaired !== null) {
        setBody(repaired);
        setError(null);
      } else {
        setError("Couldn't auto-fix this JSON — check the syntax.");
      }
    }
  }

  function save() {
    if (!name.trim()) return setError("Give the endpoint a name.");
    if (!url.trim()) return setError("Enter a URL or /path.");
    let finalBody = body;
    if (methodAllowsBody(method) && body.trim()) {
      try {
        JSON.parse(body);
      } catch {
        const repaired = repairJson(body);
        if (repaired === null) {
          return setError("Body must be valid JSON — try the Format button.");
        }
        finalBody = repaired;
        setBody(repaired);
      }
    }
    const config = {
      name: name.trim(),
      method,
      url: url.trim(),
      body: finalBody,
      // Keep path params limited to tokens actually present in the URL.
      pathParams: Object.fromEntries(
        pathTokens.map((token) => [token, pathValues[token] ?? ""])
      ),
      // Drop unnamed rows so blank fields don't reach the request.
      queryParams: queryParams.filter((param) => param.name.trim() !== ""),
      headers: endpoint?.headers,
      requestContentType: endpoint?.requestContentType,
      responseDefinitions: endpoint?.responseDefinitions,
      importMeta: endpoint?.importMeta,
      // Editing keeps the endpoint's profile; new endpoints join the
      // profile whose panel opened the form.
      backendId: endpoint?.backendId ?? formBackendId ?? undefined,
    };
    if (editingId && endpoint) {
      updateEndpoint(editingId, config);
    } else {
      addEndpoint(config);
    }
    closeForm();
  }

  return (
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

      {pathTokens.length > 0 ? (
        <Field>
          <FieldLabel>Path parameters</FieldLabel>
          <div className="flex flex-col gap-2">
            {pathTokens.map((token) => (
              <div key={token} className="flex items-center gap-2">
                <span className="w-32 shrink-0 truncate font-mono text-xs text-muted-foreground">
                  {`{${token}}`}
                </span>
                <Input
                  className="h-8 flex-1 font-mono text-xs"
                  placeholder="value"
                  value={pathValues[token] ?? ""}
                  onChange={(e) =>
                    setPathValues((prev) => ({ ...prev, [token]: e.target.value }))
                  }
                />
              </div>
            ))}
          </div>
          <FieldDescription>
            Detected from the URL — substituted into the path at Play time.
          </FieldDescription>
        </Field>
      ) : null}

      <Field>
        <QueryParamsEditor value={queryParams} onChange={setQueryParams} />
      </Field>

      {methodAllowsBody(method) ? (
        <Field>
          <div className="flex items-center justify-between">
            <FieldLabel htmlFor="ep-body">JSON body</FieldLabel>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="text-muted-foreground"
              onClick={formatBody}
            >
              <WandSparkles data-icon="inline-start" />
              Format
            </Button>
          </div>
          <Textarea
            id="ep-body"
            placeholder='{"chainId": 84532, "amount": "1000"}'
            className="min-h-32 font-mono text-xs"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <FieldDescription>
            Format also fixes unquoted keys and trailing commas. After saving,
            the body renders as droppable fields on the endpoint card.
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
  );
}
