"use client";

import { useMutation } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { AlertTriangle, FileJson, Link2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { canApplyBasicAuthSuggestion } from "@/lib/swagger/auth";
import { formatNote, parseAnySpecText, type SpecFormat } from "@/lib/swagger/parse-any-spec";
import {
  applyOpenApiImport,
  planOpenApiImport,
  type ImportAction,
} from "@/lib/swagger/plan";
import type { ParsedSpec } from "@/lib/swagger/types";
import { cn } from "@/lib/utils";
import { fetchOpenApiDocument } from "./openapi-url-import";
import { SwaggerQualitySummary } from "./swagger-quality-summary";

const ACTION_LABELS = {
  create: "new",
  update: "safe update",
  conflict: "conflict",
} as const;

function SelectionBox({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Switch
      size="sm"
      checked={checked}
      aria-label={label}
      onCheckedChange={onChange}
    />
  );
}

export function SwaggerImportDialog({ profileId }: { profileId: string }) {
  const profile = useAuthStore((state) => state.profiles[profileId]);
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const updateProfile = useAuthStore((state) => state.updateProfile);
  const endpoints = useEndpointsStore((state) => state.endpoints);
  const replaceEndpoints = useEndpointsStore((state) => state.replaceEndpoints);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [spec, setSpec] = useState<ParsedSpec | null>(null);
  const [specFormat, setSpecFormat] = useState<SpecFormat>("openapi");
  const [error, setError] = useState<string | null>(null);
  const [serverUrl, setServerUrl] = useState("");
  const [applyBaseUrl, setApplyBaseUrl] = useState(false);
  const [applyBasicAuth, setApplyBasicAuth] = useState(false);
  const [tagFilter, setTagFilter] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [explicitConflicts, setExplicitConflicts] = useState<Set<string>>(new Set());
  const urlRequestRef = useRef<AbortController | null>(null);
  const urlImport = useMutation({
    mutationFn: async (url: string) => {
      urlRequestRef.current?.abort();
      const controller = new AbortController();
      urlRequestRef.current = controller;
      try {
        return await fetchOpenApiDocument(url, controller.signal);
      } finally {
        if (urlRequestRef.current === controller) urlRequestRef.current = null;
      }
    },
    onMutate: () => setError(null),
    onSuccess: (result) => {
      setSourceUrl(result.sourceUrl);
      setText(result.text);
      parse(result.text);
    },
    onError: (caught) => {
      if (caught instanceof Error && caught.name === "AbortError") return;
      setError(caught instanceof Error ? caught.message : "The specification URL could not be loaded.");
    },
  });

  const plan = useMemo(
    () =>
      spec
        ? planOpenApiImport(spec, profileId, endpoints, {
            serverUrl: serverUrl || undefined,
            profileBaseUrl: profile?.baseUrl,
            defaultProfileId,
          })
        : null,
    [defaultProfileId, endpoints, profile?.baseUrl, profileId, serverUrl, spec]
  );

  const grouped = useMemo(() => {
    const groups = new Map<string, ImportAction[]>();
    for (const action of plan?.actions ?? []) {
      const list = groups.get(action.operation.tag) ?? [];
      list.push(action);
      groups.set(action.operation.tag, list);
    }
    const query = tagFilter.trim().toLowerCase();
    return [...groups.entries()].filter(([tag]) =>
      query ? tag.toLowerCase().includes(query) : true
    );
  }, [plan, tagFilter]);

  function reset() {
    urlRequestRef.current?.abort();
    urlRequestRef.current = null;
    setText("");
    setSourceUrl("");
    setSpec(null);
    setError(null);
    setServerUrl("");
    setApplyBaseUrl(false);
    setApplyBasicAuth(false);
    setTagFilter("");
    setSelected(new Set());
    setExplicitConflicts(new Set());
    urlImport.reset();
  }

  function parse(textToParse: string) {
    try {
      const detected = parseAnySpecText(textToParse);
      const parsed = detected.spec;
      setSpecFormat(detected.format);
      const initialServer = parsed.baseUrls[0] ?? "";
      const initialPlan = planOpenApiImport(parsed, profileId, endpoints, {
        serverUrl: initialServer || undefined,
        profileBaseUrl: profile?.baseUrl,
        defaultProfileId,
      });
      setSpec(parsed);
      setServerUrl(initialServer);
      setApplyBaseUrl(
        Boolean(/^https?:\/\//i.test(initialServer) && !profile?.baseUrl)
      );
      setApplyBasicAuth(false);
      setSelected(
        new Set(
          initialPlan.actions
            .filter((action) => action.kind !== "conflict")
            .map((action) => action.key)
        )
      );
      setExplicitConflicts(new Set());
      setError(null);
    } catch (caught) {
      setSpec(null);
      setError(caught instanceof Error ? caught.message : "Could not parse the specification.");
    }
  }

  async function readFile(file?: File) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("The specification is larger than 5 MB.");
      return;
    }
    try {
      const contents = await file.text();
      setText(contents);
      parse(contents);
    } catch {
      setError("The selected file could not be read.");
    }
  }

  function toggleAction(action: ImportAction, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(action.key);
      else next.delete(action.key);
      return next;
    });
    if (action.kind === "conflict") {
      setExplicitConflicts((current) => {
        const next = new Set(current);
        if (checked) next.add(action.key);
        else next.delete(action.key);
        return next;
      });
    }
  }

  function toggleMany(actions: ImportAction[], checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const action of actions) {
        if (action.kind === "conflict") continue;
        if (checked) next.add(action.key);
        else next.delete(action.key);
      }
      return next;
    });
  }

  function importSelected() {
    if (!spec || !plan) return;
    const freshPlan = planOpenApiImport(spec, profileId, endpoints, {
      serverUrl: serverUrl || undefined,
      profileBaseUrl: profile?.baseUrl,
      defaultProfileId,
    });
    const result = applyOpenApiImport(
      endpoints,
      freshPlan,
      selected,
      explicitConflicts
    );
    replaceEndpoints(result.endpoints);
    if (applyBaseUrl && /^https?:\/\//i.test(serverUrl)) {
      updateProfile(profileId, { baseUrl: serverUrl });
    }
    if (applyBasicAuth && canApplyBasicAuthSuggestion(profile, true)) {
      updateProfile(profileId, { authType: "credentials" });
    }
    toast.success(
      `Imported ${result.created + result.updated} endpoints — ${result.created} new, ${result.updated} updated.`
    );
    if (result.skipped > 0) {
      toast.warning(`${result.skipped} conflicting endpoints were kept unchanged.`);
    }
    setOpen(false);
    reset();
  }

  // Every operation the spec describes, not only the selected ones: the score
  // is a property of the document, and it must not move as boxes are ticked.
  const plannedEndpoints = useMemo(
    () => (plan?.actions ?? []).map((action) => action.endpoint),
    [plan]
  );
  const allNonConflicts = plan?.actions.filter((action) => action.kind !== "conflict") ?? [];
  const allSelected =
    allNonConflicts.length > 0 && allNonConflicts.every((action) => selected.has(action.key));
  const selectedCount = plan?.actions.filter((action) => selected.has(action.key)).length ?? 0;
  const authHints = [
    ...new Set(
      (spec?.operations ?? []).flatMap((operation) =>
        operation.auth.map((hint) => `${hint.name}: ${hint.kind}`)
      )
    ),
  ];
  const selectedServerIsAbsolute = /^https?:\/\//i.test(serverUrl);
  const basicAuthDetected = (spec?.operations ?? []).some((operation) =>
    operation.auth.some((hint) => hint.kind === "basic")
  );
  const canSuggestCredentials = canApplyBasicAuthSuggestion(
    profile,
    basicAuthDetected
  );

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Upload data-icon="inline-start" />
        Import OpenAPI
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) reset();
        }}
      >
        <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="font-heading">Import Swagger / OpenAPI</DialogTitle>
            <DialogDescription>
              Preview routes before adding them to {profile?.name ?? "this backend"}. Import JSON
              from a file, a public URL, or pasted text; local references are supported.
            </DialogDescription>
          </DialogHeader>

          {!spec ? (
            <div className="flex min-h-0 flex-col gap-4 overflow-auto">
              <label
                className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed p-6 text-center hover:bg-muted/40"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  void readFile(event.dataTransfer.files[0]);
                }}
              >
                <FileJson className="size-7 text-muted-foreground" />
                <span className="text-sm font-medium">Choose an OpenAPI JSON file</span>
                <span className="text-xs text-muted-foreground">Maximum 5 MB</span>
                <Input
                  type="file"
                  accept=".json,.graphql,.gql,.proto,application/json,text/plain"
                  className="max-w-sm"
                  onChange={(event) => void readFile(event.target.files?.[0])}
                />
              </label>
              <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
                <span className="h-px flex-1 bg-border" />
                or
                <span className="h-px flex-1 bg-border" />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="openapi-url" className="text-sm font-medium">
                  Import from URL
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Link2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="openapi-url"
                      type="url"
                      value={sourceUrl}
                      onChange={(event) => setSourceUrl(event.target.value)}
                      placeholder="https://api.example.com/openapi.json"
                      className="pl-9 font-mono text-xs"
                      disabled={urlImport.isPending}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!sourceUrl.trim() || urlImport.isPending}
                    onClick={() => urlImport.mutate(sourceUrl.trim())}
                  >
                    {urlImport.isPending ? "Loading…" : "Fetch & preview"}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Public HTTP or HTTPS JSON URL · maximum 5 MB
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
                <span className="h-px flex-1 bg-border" />
                or
                <span className="h-px flex-1 bg-border" />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="openapi-json" className="text-sm font-medium">
                  Or paste JSON
                </label>
                <Textarea
                  id="openapi-json"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder='{"openapi":"3.1.0","info":{"title":"My API"},"paths":{}}'
                  // Cap the height — the base Textarea uses field-sizing-content
                  // and would otherwise grow to fit a whole pasted spec and
                  // overflow the screen. Scroll past the cap instead.
                  className="max-h-[40vh] min-h-44 overflow-auto font-mono text-xs"
                />
                <Button onClick={() => parse(text)} disabled={!text.trim()} className="self-end">
                  Preview specification
                </Button>
              </div>
              {error ? (
                <Alert variant="destructive">
                  <AlertTriangle />
                  <AlertTitle>Could not load specification</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
              <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 md:grid-cols-2">
                <div>
                  <p className="font-heading font-semibold">{spec.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {specFormat === "openapi"
                      ? `OpenAPI ${spec.version}`
                      : specFormat === "asyncapi"
                        ? `AsyncAPI ${spec.version}`
                        : specFormat === "graphql"
                          ? "GraphQL schema"
                          : "Protobuf / gRPC"}{" "}
                    · {spec.operations.length} operations
                  </p>
                </div>
                {spec.baseUrls.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    <Select value={serverUrl} onValueChange={setServerUrl}>
                      <SelectTrigger className="w-full font-mono text-xs">
                        <SelectValue placeholder="Choose server" />
                      </SelectTrigger>
                      <SelectContent>
                        {spec.baseUrls.map((url) => (
                          <SelectItem key={url} value={url} className="font-mono text-xs">
                            {url}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {selectedServerIsAbsolute ? (
                      <label className="flex items-center gap-2 text-xs">
                        <SelectionBox
                          checked={applyBaseUrl}
                          label="Apply selected server to backend"
                          onChange={setApplyBaseUrl}
                        />
                        Apply selected server to backend base URL
                      </label>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Relative server paths are prefixed to imported routes.
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    No server URL found; existing backend base URL will be used.
                  </p>
                )}
              </div>

              {formatNote(specFormat) ? (
                <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                  {formatNote(specFormat)}
                </p>
              ) : null}

              <SwaggerQualitySummary endpoints={plannedEndpoints} />

              {spec.warnings.length > 0 || authHints.length > 0 ? (
                <Alert>
                  <AlertTriangle />
                  <AlertTitle>Import notes</AlertTitle>
                  <AlertDescription>
                    {[...spec.warnings, ...authHints.map((hint) => `Auth hint — ${hint}`)].join(" ")}
                  </AlertDescription>
                </Alert>
              ) : null}

              {canSuggestCredentials ? (
                <label className="flex items-center gap-2 text-sm">
                  <SelectionBox
                    checked={applyBasicAuth}
                    label="Switch this untouched backend to credentials authentication"
                    onChange={setApplyBasicAuth}
                  />
                  Use the credentials authentication flow suggested by Basic auth
                </label>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <SelectionBox
                    checked={allSelected}
                    label="Select all safe operations"
                    onChange={(checked) => toggleMany(allNonConflicts, checked)}
                  />
                  Select all safe operations
                </label>
                <div className="flex items-center gap-2">
                  <Input
                    value={tagFilter}
                    onChange={(event) => setTagFilter(event.target.value)}
                    aria-label="Filter endpoint tags"
                    placeholder="Filter tags"
                    className="h-8 w-40"
                  />
                  <span className="text-xs text-muted-foreground">{selectedCount} selected</span>
                </div>
              </div>

              <div className="max-h-[55vh] min-h-0 flex-1 overflow-y-auto rounded-lg border">
                <div className="flex flex-col gap-4 p-3">
                  {grouped.map(([tag, actions]) => {
                    const safe = actions.filter((action) => action.kind !== "conflict");
                    const checked = safe.length > 0 && safe.every((action) => selected.has(action.key));
                    return (
                      <section key={tag} className="flex flex-col gap-2">
                        <div className="flex items-center justify-between border-b pb-1.5">
                          <label className="flex items-center gap-2 text-sm font-semibold">
                            <SelectionBox
                              checked={checked}
                              label={`Select tag ${tag}`}
                              onChange={(next) => toggleMany(actions, next)}
                            />
                            {tag}
                          </label>
                          <span className="text-xs text-muted-foreground">{actions.length}</span>
                        </div>
                        {actions.map((action) => (
                          <label
                            key={action.key}
                            className={cn(
                              " cursor-pointer flex items-start gap-2 rounded-md border p-2.5",
                              action.kind === "conflict" && "border-amber-500/40 bg-amber-500/5"
                            )}
                          >
                          <div className="flex w-fit gap-1 items-center">
                              <SelectionBox
                              checked={selected.has(action.key)}
                              label={`Import ${action.key}`}
                              onChange={(next) => toggleAction(action, next)}
                            />
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {action.operation.method}
                            </Badge>
                          </div>
                           <div className="flex-1 flex justify-between w-full">
                             <span className="min-w-0">
                              <span className="block truncate font-mono text-xs">
                                {action.operation.path}
                              </span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {action.operation.summary}
                              </span>
                              {action.reason ? (
                                <span className="block text-[10px] text-amber-700">{action.reason}</span>
                              ) : null}
                              {action.operation.warnings.length > 0 ? (
                                <span className="block text-[10px] text-muted-foreground">
                                  {action.operation.warnings.join(" ")}
                                </span>
                              ) : null}
                            </span>
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px]",
                                action.kind === "conflict" && "border-amber-500 text-amber-700"
                              )}
                            >
                              {ACTION_LABELS[action.kind]}
                            </Badge>
                           </div>
                          </label>
                        ))}
                      </section>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            {spec ? (
              <>
                <Button variant="outline" onClick={reset}>Choose another file</Button>
                <Button onClick={importSelected} disabled={selectedCount === 0}>
                  Import {selectedCount} {selectedCount === 1 ? "endpoint" : "endpoints"}
                </Button>
              </>
            ) : (
              <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
