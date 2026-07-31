"use client";

import { useState } from "react";
import { CalendarClock, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MINIMUM_DEPRECATION_DAYS,
  type DeprecationView,
} from "@/lib/contracts-api/lifecycle";

/**
 * Promises about what is going away, with a date on them.
 *
 * A deprecation without a sunset date is a wish. The form requires one and
 * defaults to a window long enough to migrate in, because the whole point is
 * that consumers get warning proportional to the work.
 *
 * Declaring one is admin-only: it is a promise made on behalf of the team, and
 * removing an operation later depends on it having been made.
 */
export function ContractDeprecationsPanel({
  operationKeys,
  deprecations,
  canDeprecate,
  onDeprecate,
  onWithdraw,
}: {
  operationKeys: readonly string[];
  deprecations: readonly DeprecationView[];
  canDeprecate: boolean;
  onDeprecate: (input: {
    operationKey: string;
    sunsetAt: string;
    reason: string;
    replacement?: string;
  }) => void;
  onWithdraw: (id: string) => void;
}) {
  const [operationKey, setOperationKey] = useState("");
  // Computed once on mount: reading the clock during render would make the
  // default shift under the user every time the component re-renders.
  const [sunsetAt, setSunsetAt] = useState(() =>
    new Date(Date.now() + MINIMUM_DEPRECATION_DAYS * 86_400_000).toISOString().slice(0, 10)
  );
  const [reason, setReason] = useState("");
  const [replacement, setReplacement] = useState("");

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarClock className="size-4" /> Deprecations
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {deprecations.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing is deprecated. Removing an operation that was never deprecated gives consumers
            no warning at all, and the release check will say so.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {deprecations.map((entry) => (
              <li key={entry.id} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-mono text-sm">{entry.operationKey}</span>
                      <Badge
                        className={
                          entry.overdue
                            ? "bg-destructive/10 text-destructive"
                            : "bg-muted text-muted-foreground"
                        }
                      >
                        {entry.overdue
                          ? "overdue"
                          : entry.status === "sunset"
                            ? "sunset"
                            : `${entry.daysRemaining} day(s) left`}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {entry.reason}
                      {entry.replacement ? ` Use ${entry.replacement} instead.` : ""}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Declared by {entry.declaredBy} · sunset {entry.sunsetAt.slice(0, 10)}
                    </p>
                  </div>
                  {canDeprecate ? (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() => onWithdraw(entry.id)}
                      aria-label={`Withdraw ${entry.operationKey}`}
                    >
                      <Trash2 />
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}

        {canDeprecate ? (
          <div className="flex flex-col gap-2 rounded-lg border p-3">
            <span className="text-xs font-medium text-muted-foreground">Deprecate an operation</span>
            <div className="grid gap-2 sm:grid-cols-2">
              <Select value={operationKey} onValueChange={setOperationKey}>
                <SelectTrigger aria-label="Operation to deprecate">
                  <SelectValue placeholder="Choose an operation" />
                </SelectTrigger>
                <SelectContent>
                  {operationKeys.map((key) => (
                    <SelectItem key={key} value={key}>
                      {key}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="date"
                value={sunsetAt}
                onChange={(event) => setSunsetAt(event.target.value)}
                aria-label="Sunset date"
              />
              <Input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Why is it going away?"
                aria-label="Deprecation reason"
              />
              <Input
                value={replacement}
                onChange={(event) => setReplacement(event.target.value)}
                placeholder="Replacement, if any"
                aria-label="Replacement operation"
              />
            </div>
            <Button
              type="button"
              className="self-start"
              disabled={operationKey.length === 0 || reason.trim().length === 0}
              onClick={() => {
                onDeprecate({
                  operationKey,
                  sunsetAt,
                  reason: reason.trim(),
                  ...(replacement.trim() ? { replacement: replacement.trim() } : {}),
                });
                setOperationKey("");
                setReason("");
                setReplacement("");
              }}
            >
              Deprecate
            </Button>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Only an admin can deprecate an operation — it is a promise made on behalf of the team.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
