"use client";

import { useState } from "react";
import {
  ChevronDown,
  Pencil,
  PictureInPicture2,
  Play,
  Trash2,
} from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  useEndpointsStore,
  type EndpointConfig,
} from "@/lib/stores/endpoints-store";
import { usePanelsStore } from "@/lib/stores/panels-store";
import { cn } from "@/lib/utils";
import { methodAllowsBody } from "@/lib/endpoints/types";
import { useEndpointPlay } from "./hooks/use-endpoint-play";
import { BodyTree } from "./body-tree";
import { EndpointRequestFields } from "./endpoint-request-fields";
import { EndpointResponseDocs } from "./endpoint-response-docs";
import { ValueTree } from "@/components/shared/value-tree";

export function EndpointCard({
  endpoint,
  floating = false,
}: {
  endpoint: EndpointConfig;
  /** True when rendered inside a floating panel — hides the pop-out button. */
  floating?: boolean;
}) {
  const response = useEndpointsStore((s) => s.responses[endpoint.id]);
  const removeEndpoint = useEndpointsStore((s) => s.removeEndpoint);
  const openForm = useEndpointsStore((s) => s.openForm);
  const openPanel = usePanelsStore((s) => s.openPanel);
  const { play, isPlaying } = useEndpointPlay(endpoint);
  const [open, setOpen] = useState(true);

  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
            {endpoint.method}
          </Badge>
          <span className="truncate text-sm font-medium">{endpoint.name}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!floating ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Float ${endpoint.name}`}
              className="text-muted-foreground"
              onClick={() =>
                openPanel(`endpoint:${endpoint.id}`, {
                  kind: "endpoint",
                  endpointId: endpoint.id,
                  w: 460,
                  h: 560,
                })
              }
            >
              <PictureInPicture2 />
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Edit ${endpoint.name}`}
            className="text-muted-foreground"
            onClick={() => openForm({ editingId: endpoint.id })}
          >
            <Pencil />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Remove ${endpoint.name}`}
            className="text-muted-foreground hover:text-destructive"
            onClick={() => removeEndpoint(endpoint.id)}
          >
            <Trash2 />
          </Button>
          <Button
            size="sm"
            disabled={isPlaying}
            onClick={() => play()}
            aria-label={`Play ${endpoint.name}`}
          >
            {isPlaying ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <Play data-icon="inline-start" />
            )}
            Play
          </Button>
        </div>
      </div>

      <p className="truncate font-mono text-[11px] text-muted-foreground">
        {endpoint.url}
      </p>

      <EndpointRequestFields endpoint={endpoint} />

      {methodAllowsBody(endpoint.method) ? (
        <div className="flex flex-col gap-1.5 rounded-md border border-dashed p-2">
          <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            Body — drop values onto fields
          </span>
          <BodyTree endpointId={endpoint.id} body={endpoint.body} />
        </div>
      ) : null}

      <EndpointResponseDocs responses={endpoint.responseDefinitions ?? []} />

      {response ? (
        <Collapsible open={open} onOpenChange={setOpen}>
          <div className="flex items-center justify-between">
            <Badge
              variant={response.ok ? "secondary" : "destructive"}
              className={cn(
                response.ok && "border-success/40 bg-success/10 text-success"
              )}
            >
              {response.status === 0 ? "network error" : response.status}
            </Badge>
            <CollapsibleTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Toggle response"
                className="text-muted-foreground"
              >
                <ChevronDown
                  className={cn(
                    "transition-transform duration-200",
                    open && "rotate-180"
                  )}
                />
              </Button>
            </CollapsibleTrigger>
          </div>
          <CollapsibleContent className="pt-2">
            {response.ok ? (
              <ValueTree
                source={{ kind: "endpoint", sourceId: endpoint.id }}
                data={response.data}
              />
            ) : (
              <p className="font-mono text-xs break-all text-destructive">
                {typeof response.data === "string"
                  ? response.data
                  : JSON.stringify(response.data)}
              </p>
            )}
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  );
}
