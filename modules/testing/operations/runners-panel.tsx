"use client";

import { useState } from "react";
import { Server } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

/**
 * Runners for APIs this server cannot reach.
 *
 * The direction is inverted on purpose: the runner polls out rather than being
 * called in, so a private network needs no inbound firewall rule — usually the
 * entire reason a self-hosted runner is wanted.
 *
 * The token is shown once. Only its hash is stored, so a lost token is
 * replaced rather than recovered, which is the only honest offer a server that
 * cannot read its own secrets can make.
 */
export function RunnersPanel({
  jobs,
  canRegister,
  onRegister,
}: {
  jobs: readonly {
    id: string;
    backendId: string;
    status: string;
    createdAt: string;
    error?: string;
    passed?: number;
    total?: number;
  }[];
  canRegister: boolean;
  onRegister: (name: string) => Promise<string>;
}) {
  const [name, setName] = useState("");
  const [token, setToken] = useState<string | undefined>(undefined);

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Server className="size-4" /> Self-hosted runners
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          For an API this server cannot reach. The runner polls for work, executes it where the
          API is reachable, and reports back — nothing listens on the private side.
        </p>

        {canRegister ? (
          <div className="flex flex-col gap-2 rounded-lg border p-3">
            <span className="text-xs font-medium text-muted-foreground">Register a runner</span>
            <div className="flex flex-wrap gap-2">
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. vpc-runner-1"
                aria-label="Runner name"
                className="min-w-0 flex-1"
              />
              <Button
                type="button"
                disabled={name.trim().length === 0}
                onClick={() => {
                  void onRegister(name.trim()).then((issued) => {
                    setToken(issued);
                    setName("");
                  });
                }}
              >
                Register
              </Button>
            </div>
            {token ? (
              <div className="flex flex-col gap-1 rounded-lg border border-dashed p-3">
                <p className="text-xs font-medium">
                  Copy this token now — it is not shown again.
                </p>
                <code className="overflow-x-auto font-mono text-xs">{token}</code>
                <pre className="mt-1 overflow-x-auto rounded bg-muted/50 p-2 font-mono text-xs">
                  {`export CT_BASE_URL_BACKEND_BASE_URL=https://internal.example.com
pnpm dlx contract-tester-cli agent \\
  --server ${typeof window === "undefined" ? "https://your-app" : window.location.origin} \\
  --token ${token}`}
                </pre>
              </div>
            ) : null}
          </div>
        ) : null}

        {jobs.length === 0 ? (
          <p className="text-sm text-muted-foreground">No job has been queued for a runner.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {jobs.slice(0, 20).map((job) => (
              <li
                key={job.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
              >
                <span className="min-w-0 truncate font-mono">{job.backendId}</span>
                <span className="flex items-center gap-2">
                  {job.total !== undefined ? (
                    <span className="text-muted-foreground">
                      {job.passed}/{job.total} passed
                    </span>
                  ) : null}
                  {job.error ? (
                    <span className="truncate text-muted-foreground">{job.error}</span>
                  ) : null}
                  <Badge variant={job.status === "failed" ? "destructive" : "outline"}>
                    {job.status}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
