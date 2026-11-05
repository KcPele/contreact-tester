"use client";

import { useState } from "react";
import { Eye, EyeOff, GitBranch, RefreshCw } from "lucide-react";
import { CopyButton } from "@/components/shared/copy-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useGithubSetup } from "../hooks/use-automation-detail";

function Row({ label, value, secret }: { label: string; value: string; secret?: boolean }) {
  const [shown, setShown] = useState(!secret);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-2 py-1.5">
        <code className="min-w-0 flex-1 truncate font-mono text-xs">{shown ? value : "•".repeat(32)}</code>
        {secret ? <Button variant="ghost" size="icon" className="size-7" onClick={() => setShown(!shown)} aria-label={shown ? "Hide secret" : "Show secret"}>{shown ? <EyeOff /> : <Eye />}</Button> : null}
        <CopyButton value={value} />
      </div>
    </div>
  );
}

/** Webhook and GitHub Actions instructions for a push-triggered automation. */
export function GithubSetupPanel({ automationId, enabled, onRotate, rotating }: { automationId: string; enabled: boolean; onRotate: () => void; rotating: boolean }) {
  const setup = useGithubSetup(automationId, enabled);
  if (!enabled) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><GitBranch className="size-4 text-brass" /> Connect GitHub</CardTitle>
        <CardDescription>Pick one: a repository webhook (fire-and-forget) or an Actions workflow (blocks the job and fails it when the automation fails).</CardDescription>
        <CardAction><Button variant="ghost" size="sm" onClick={onRotate} disabled={rotating}><RefreshCw /> Rotate secret</Button></CardAction>
      </CardHeader>
      <CardContent>
        {setup.isLoading ? <Skeleton className="h-32 w-full" /> : setup.error ? (
          <Alert variant="destructive"><AlertDescription>{setup.error.message}</AlertDescription></Alert>
        ) : setup.data ? (
          <Tabs defaultValue="webhook">
            <TabsList><TabsTrigger value="webhook">Webhook</TabsTrigger><TabsTrigger value="actions">GitHub Actions</TabsTrigger></TabsList>
            <TabsContent value="webhook" className="mt-4 flex flex-col gap-3">
              <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                <li>Repository → Settings → Webhooks → Add webhook.</li>
                <li>Paste the payload URL and secret; content type <code>application/json</code>.</li>
                <li>Choose “Just the push event”. GitHub&apos;s ping will show a green tick.</li>
              </ol>
              <Row label="Payload URL" value={setup.data.endpoint} />
              <Row label="Secret" value={setup.data.secret} secret />
            </TabsContent>
            <TabsContent value="actions" className="mt-4 flex flex-col gap-3">
              <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                <li>Add a repository secret named <code>{setup.data.secretName}</code> with the value below.</li>
                <li>Commit the workflow to <code>.github/workflows/audit.yml</code>.</li>
              </ol>
              <Row label={setup.data.secretName} value={setup.data.secret} secret />
              <div className="relative">
                <div className="absolute top-2 right-2"><CopyButton value={setup.data.workflow} /></div>
                <pre className="max-h-80 overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-xs">{setup.data.workflow}</pre>
              </div>
            </TabsContent>
          </Tabs>
        ) : null}
      </CardContent>
    </Card>
  );
}
