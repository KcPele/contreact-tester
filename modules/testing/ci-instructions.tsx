"use client";

import { Check, Copy, Terminal } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { copyToClipboard, useCiSnippets, type CiSnippet } from "./use-ci-snippets";

function CommandBlock({ snippet }: { snippet: CiSnippet }) {
  const [copied, setCopied] = useState(false);

  async function copy(): Promise<void> {
    await copyToClipboard(snippet.command, snippet.title);
    setCopied(true);
    setTimeout(() => setCopied(false), 2_000);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">{snippet.title}</p>
          <p className="text-xs text-muted-foreground">{snippet.description}</p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => void copy()}
          aria-label={`Copy command for ${snippet.title}`}
        >
          {copied ? <Check /> : <Copy />}
        </Button>
      </div>
      <pre className="max-w-full overflow-x-auto rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed">
        <code>{snippet.command}</code>
      </pre>
    </div>
  );
}

export function CiInstructions({ fileName }: { fileName: string }) {
  const { baseUrlVariable, snippets } = useCiSnippets(fileName);

  return (
    <div className="flex flex-col gap-5 pb-4">
      <Alert>
        <Terminal />
        <AlertTitle>Run these tests outside the app</AlertTitle>
        <AlertDescription>
          Export the project, commit it, and the same tests run on every pull request — blocking a merge when the API breaks. Nobody needs to open this app.
        </AlertDescription>
      </Alert>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">Base URL variable</span>
        <Badge variant="outline" className="font-mono text-xs">{baseUrlVariable}</Badge>
      </div>

      {snippets.map((snippet) => (
        <CommandBlock key={snippet.id} snippet={snippet} />
      ))}

      <p className="text-xs text-muted-foreground">
        Exit codes: <span className="font-mono">0</span> everything passed ·{" "}
        <span className="font-mono">1</span> a test failed ·{" "}
        <span className="font-mono">2</span> the run could not start. See the{" "}
        <Link href="/docs/headless-testing" className="underline underline-offset-2">
          headless testing guide
        </Link>{" "}
        for reporters, sharding, and the CI workflow.
      </p>
    </div>
  );
}
