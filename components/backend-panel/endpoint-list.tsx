"use client";

import { useState } from "react";
import { Plus, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { EndpointCard } from "./endpoint-card";
import { EndpointFormDialog } from "./endpoint-form";

export function EndpointList() {
  const endpoints = useEndpointsStore((s) => s.endpoints);
  const [adding, setAdding] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="font-heading text-base font-semibold">Endpoints</h3>
        <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
          <Plus data-icon="inline-start" />
          Add
        </Button>
      </div>

      {endpoints.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center">
          <Radio className="size-5 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Add a backend endpoint, hit Play, then drag response fields onto
            contract inputs.
          </p>
        </div>
      ) : (
        endpoints.map((endpoint) => (
          <EndpointCard key={endpoint.id} endpoint={endpoint} />
        ))
      )}

      <EndpointFormDialog open={adding} onOpenChange={setAdding} />
    </div>
  );
}
