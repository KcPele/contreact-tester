"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useBackendScan } from "../hooks/use-backend-scan";
import { CheckPicker } from "./check-picker";
import { EndpointPicker } from "./endpoint-picker";
import { ScanControls } from "./scan-controls";

export function BackendScanView() {
  const hydrated = useHydrated();
  const state = useBackendScan();
  if (!hydrated) return <Skeleton className="h-96 w-full" />;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-6">
        <EndpointPicker state={state} />
        <CheckPicker state={state} />
      </div>
      <div className="order-first lg:order-none"><ScanControls state={state} /></div>
    </div>
  );
}
