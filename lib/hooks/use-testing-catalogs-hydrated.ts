"use client";

import { useSyncExternalStore } from "react";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useTestingDataStore } from "@/lib/stores/testing-data-store";
import { useTestWorkflowsStore } from "@/lib/stores/test-workflows-store";

const stores = [
  useAuthStore,
  useApiTestsStore,
  useEndpointsStore,
  useTestingDataStore,
  useTestWorkflowsStore,
] as const;

function subscribe(onStoreChange: () => void): () => void {
  const unsubscribers = stores.flatMap((store) => [
    store.persist.onHydrate(onStoreChange),
    store.persist.onFinishHydration(onStoreChange),
  ]);
  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

function hydrated(): boolean {
  return stores.every((store) => store.persist.hasHydrated());
}

export function useTestingCatalogsHydrated(): boolean {
  return useSyncExternalStore(subscribe, hydrated, () => false);
}
