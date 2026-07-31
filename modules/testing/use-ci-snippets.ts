"use client";

import { useMemo } from "react";
import { toast } from "sonner";
import {
  BASE_URL_ENV_PREFIX,
  environmentVariableName,
} from "@/lib/cli/runtime-config";
import { PROJECT_BASE_URL_REFERENCE } from "./project-manifest-adapter";

/**
 * Builds the exact commands for running this backend's exported project
 * headlessly.
 *
 * The environment variable name is derived with the same helper the runner
 * uses, so what the dialog shows can never drift from what the CLI expects.
 */

/** Published runner. `pnpm dlx` fetches it on demand — nothing to install. */
export const CLI_PACKAGE = "contract-tester-cli";

export type CiSnippet = {
  id: string;
  title: string;
  description: string;
  command: string;
};

export function useCiSnippets(fileName: string) {
  return useMemo(() => {
    const baseUrlVariable = environmentVariableName(
      BASE_URL_ENV_PREFIX,
      PROJECT_BASE_URL_REFERENCE
    );

    const snippets: CiSnippet[] = [
      {
        id: "unpack",
        title: "1. Commit the project",
        description:
          "No install needed — pnpm dlx fetches the runner on demand. This splits the export into one reviewable file per endpoint, test, and suite, so changes show up as normal diffs in a pull request.",
        command: [
          `pnpm dlx ${CLI_PACKAGE} unpack ${fileName} testing/`,
          "git add testing/ && git commit -m \"add API contract tests\"",
        ].join("\n"),
      },
      {
        id: "run",
        title: "2. Run it anywhere",
        description:
          "The base URL comes from the environment, never from the committed project. Exits 1 when any assertion fails, which is what fails a CI build.",
        command: [
          `export ${baseUrlVariable}=https://your-api.example.com`,
          `pnpm dlx ${CLI_PACKAGE} run testing/`,
        ].join("\n"),
      },
      {
        id: "notify",
        title: "3. Tell a channel when it breaks",
        description:
          "Posts only on failure by default. A bot that announces every green run gets muted, and then it is not there for the run that matters.",
        command: [
          `pnpm dlx ${CLI_PACKAGE} run testing/ \\`,
          "  --notify https://hooks.slack.com/services/... \\",
          "  --notify-on on-failure",
        ].join("\n"),
      },
      {
        id: "lint",
        title: "4. Gate on spec quality",
        description:
          "Coverage cannot mean more than the documentation it was derived from. This sends no request and needs no base URL.",
        command: `pnpm dlx ${CLI_PACKAGE} lint testing/ --min-score 80`,
      },
      {
        id: "mock",
        title: "5. Serve a mock instead",
        description:
          "Answers with responses shaped by your imported schemas. Use it to build against an endpoint before it ships, or as the target for a pull request gate so merges never depend on a shared environment.",
        command: `pnpm dlx ${CLI_PACKAGE} mock testing/ --port 4010`,
      },
    ];

    return { baseUrlVariable, snippets };
  }, [fileName]);
}

export async function copyToClipboard(value: string, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(`${label} copied`);
  } catch {
    toast.error("Clipboard is unavailable in this browser");
  }
}
