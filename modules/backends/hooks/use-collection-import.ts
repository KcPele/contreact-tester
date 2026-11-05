"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useFileText } from "@/components/hooks/use-file-text";
import { parseCollectionText, type ImportedCollection } from "@/lib/importers";
import { planCollectionImport, statusTestFor } from "@/lib/importers/plan";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";

/** Parse, preview and apply a Postman collection or HAR recording to one backend. */
export function useCollectionImport(profileId: string, onDone: () => void) {
  const profile = useAuthStore((state) => state.profiles[profileId]);
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const updateProfile = useAuthStore((state) => state.updateProfile);
  const endpoints = useEndpointsStore((state) => state.endpoints);
  const addEndpoint = useEndpointsStore((state) => state.addEndpoint);
  const updateEndpoint = useEndpointsStore((state) => state.updateEndpoint);
  const addTestCase = useApiTestsStore((state) => state.addTestCase);
  const addSuite = useApiTestsStore((state) => state.addSuite);

  const source = useFileText();
  const [collection, setCollection] = useState<ImportedCollection | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [applyBaseUrl, setApplyBaseUrl] = useState(false);
  const [createTests, setCreateTests] = useState(true);
  const [query, setQuery] = useState("");

  const baseUrl = applyBaseUrl && collection?.suggestedBaseUrl ? collection.suggestedBaseUrl : profile?.baseUrl ?? "";
  const plan = useMemo(
    () => (collection ? planCollectionImport(collection, { profileId, baseUrl, existing: endpoints, defaultProfileId }) : []),
    [collection, profileId, baseUrl, endpoints, defaultProfileId]
  );
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? plan.filter((item) => `${item.request.method} ${item.request.name} ${item.request.path} ${item.request.folder}`.toLowerCase().includes(needle)) : plan;
  }, [plan, query]);
  const testable = plan.filter((item) => selected.has(item.request.key) && statusTestFor(item.request)).length;

  function preview() {
    try {
      const parsed = parseCollectionText(source.text);
      if (parsed.requests.length === 0) throw new Error("No API requests were found in this file.");
      setCollection(parsed);
      const suggest = Boolean(parsed.suggestedBaseUrl && !profile?.baseUrl);
      setApplyBaseUrl(suggest);
      const initialBase = suggest ? parsed.suggestedBaseUrl! : profile?.baseUrl ?? "";
      const initial = planCollectionImport(parsed, { profileId, baseUrl: initialBase, existing: endpoints, defaultProfileId });
      setSelected(new Set(initial.filter((item) => !item.duplicateOf).map((item) => item.request.key)));
    } catch (error) {
      source.setError(error instanceof Error ? error.message : "Could not read the file.");
    }
  }

  function toggle(key: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function toggleAll(checked: boolean) {
    setSelected(new Set(checked ? visible.map((item) => item.request.key) : []));
  }

  function apply() {
    if (!collection) return;
    if (applyBaseUrl && collection.suggestedBaseUrl) updateProfile(profileId, { baseUrl: collection.suggestedBaseUrl });
    let created = 0;
    let updated = 0;
    const testIds: string[] = [];
    for (const item of plan.filter((entry) => selected.has(entry.request.key))) {
      let endpointId = item.duplicateOf;
      if (endpointId) {
        updateEndpoint(endpointId, item.endpoint);
        updated += 1;
      } else {
        endpointId = addEndpoint(item.endpoint);
        created += 1;
      }
      const test = createTests ? statusTestFor(item.request) : null;
      if (test) {
        testIds.push(addTestCase({ endpointId, name: test.name, enabled: true, requestVariant: "default", assertions: test.assertions, source: "manual" }));
      }
    }
    if (testIds.length) {
      addSuite({ backendId: profileId, name: `Imported: ${collection.title}`, testCaseIds: testIds, stopOnFailure: false });
    }
    toast.success(
      `Imported ${created + updated} endpoints (${created} new, ${updated} updated)${testIds.length ? ` and ${testIds.length} tests in a new suite` : ""}.`
    );
    reset();
    onDone();
  }

  function reset() {
    source.setText("");
    setCollection(null);
    setSelected(new Set());
    setQuery("");
  }

  return {
    source, collection, plan, visible, selected, toggle, toggleAll, query, setQuery,
    applyBaseUrl, setApplyBaseUrl, createTests, setCreateTests, testable,
    profileBaseUrl: profile?.baseUrl ?? "", profileName: profile?.name ?? "this backend",
    preview, apply, reset,
  };
}

export type CollectionImportState = ReturnType<typeof useCollectionImport>;
