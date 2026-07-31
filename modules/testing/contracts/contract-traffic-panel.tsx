"use client";

import { Radio, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { TrafficSample } from "@/lib/contracts-api/traffic-recording";

/**
 * Recording what actually calls this API.
 *
 * The proxy already sees every request, so this is the cheapest possible source
 * of truth about real usage. What it stores is **shape only** — paths, types,
 * statuses, counts. Real traffic carries tokens and customer data, and a
 * testing tool that quietly accumulated those would be a liability.
 *
 * Recording is off by default and per backend, so it is never left on for an
 * API somebody forgot about.
 */
export function ContractTrafficPanel({
  recording,
  onRecordingChange,
  samples,
  onClear,
  consumerName,
  onConsumerNameChange,
  onRecordConsumer,
}: {
  recording: boolean;
  onRecordingChange: (enabled: boolean) => void;
  samples: readonly TrafficSample[];
  onClear: () => void;
  consumerName: string;
  onConsumerNameChange: (value: string) => void;
  onRecordConsumer: () => void;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <Radio className="size-4" /> Observed traffic
          </span>
          <label className="flex items-center gap-2 text-sm font-normal">
            <Switch checked={recording} onCheckedChange={onRecordingChange} />
            {recording ? "Recording" : "Not recording"}
          </label>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Every request this app sends to the backend is recorded as shape — paths, statuses, and
          field names. No values are stored, and credential-bearing inputs are not recorded even
          by name.
        </p>

        {samples.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {recording
              ? "Nothing observed yet. Play an endpoint or run a suite."
              : "Turn recording on, then use the API as a consumer would."}
          </p>
        ) : (
          <>
            <ul className="flex flex-col gap-1">
              {samples.slice(0, 20).map((sample) => (
                <li
                  key={sample.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
                >
                  <span className="min-w-0 truncate font-mono text-xs">
                    {sample.operationKey}
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant="outline">{sample.statuses.join(", ")}</Badge>
                    {sample.responseBodyPaths.length} field(s) · {sample.observations} call(s)
                  </span>
                </li>
              ))}
            </ul>

            <div className="flex flex-col gap-2 rounded-lg border p-3">
              <span className="text-xs font-medium text-muted-foreground">
                Record this as a consumer
              </span>
              <p className="text-xs text-muted-foreground">
                Response fields are recorded as &ldquo;reads&rdquo;. The proxy sees what a
                consumer received, not what it looked at, so review the contract before trusting
                it as a deploy gate.
              </p>
              <div className="flex flex-wrap gap-2">
                <Input
                  value={consumerName}
                  onChange={(event) => onConsumerNameChange(event.target.value)}
                  placeholder="Consumer name, e.g. web-app"
                  aria-label="Consumer name"
                  className="min-w-0 flex-1"
                />
                <Button
                  type="button"
                  onClick={onRecordConsumer}
                  disabled={consumerName.trim().length === 0}
                >
                  Record consumer
                </Button>
              </div>
            </div>

            <Button type="button" variant="ghost" size="sm" className="self-start" onClick={onClear}>
              <Trash2 data-icon="inline-start" /> Clear observed traffic
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
