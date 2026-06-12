"use client";

import { useEffect } from "react";
import { checkAuth } from "@/lib/stores/sync/is-logged-in";
import {
  hydrateContracts,
  initContractsSync,
} from "@/lib/stores/sync/contracts-sync";
import {
  hydrateEndpoints,
  initEndpointsSync,
} from "@/lib/stores/sync/endpoints-sync";
import {
  hydrateActivity,
  initActivitySync,
} from "@/lib/stores/sync/activity-sync";
import {
  hydrateWorkspace,
  initWorkspaceSync,
} from "@/lib/stores/sync/workspace-sync";

export function AuthHydrator() {
  useEffect(() => {
    async function init() {
      const { loggedIn } = await checkAuth();
      if (!loggedIn) return;

      await Promise.all([
        hydrateContracts(),
        hydrateEndpoints(),
        hydrateActivity(),
        hydrateWorkspace(),
      ]);

      initContractsSync();
      initEndpointsSync();
      initActivitySync();
      initWorkspaceSync();
    }
    init();
  }, []);

  return null;
}
