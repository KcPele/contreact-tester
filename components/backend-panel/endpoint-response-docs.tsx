"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { EndpointResponseDefinition } from "@/lib/stores/endpoints-store";
import { cn } from "@/lib/utils";

export function EndpointResponseDocs({
  responses,
}: {
  responses: EndpointResponseDefinition[];
}) {
  const [open, setOpen] = useState(false);
  if (responses.length === 0) return null;
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="flex items-center justify-between rounded-md border border-dashed px-2 py-1.5">
        <span className="text-[11px] font-medium text-muted-foreground">
          Documented responses ({responses.length})
        </span>
        <CollapsibleTrigger asChild>
          <Button variant="ghost" size="icon-xs" aria-label="Toggle documented responses">
            <ChevronDown className={cn("transition-transform", open && "rotate-180")} />
          </Button>
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className="flex flex-col gap-2 pt-2">
        {responses.map((response) => (
          <div key={`${response.status}-${response.contentType ?? "none"}`} className="rounded-md border p-2">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="font-mono text-[10px]">
                {response.status}
              </Badge>
              <span className="truncate text-[11px] text-muted-foreground">
                {response.description || "No description"}
              </span>
            </div>
            {response.contentType ? (
              <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                {response.contentType}
              </p>
            ) : null}
            {response.example ? (
              <pre className="mt-2 max-h-40 overflow-auto rounded bg-muted p-2 font-mono text-[10px] whitespace-pre-wrap">
                {response.example}
              </pre>
            ) : null}
          </div>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}
