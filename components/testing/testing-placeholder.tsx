import Link from "next/link";
import { Bot, Layers3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

export function TestingPlaceholder({
  kind,
  backendId,
}: {
  kind: "suites" | "ai";
  backendId: string;
}) {
  const ai = kind === "ai";
  const Icon = ai ? Bot : Layers3;
  return (
    <Empty className="min-h-[24rem] border bg-card">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Icon /></EmptyMedia>
        <EmptyTitle>{ai ? "AI Runner" : "Test suites"}</EmptyTitle>
        <EmptyDescription>
          {ai
            ? "OpenRouter model selection and supervised AI test generation are being connected to the deterministic runner."
            : "Ordered suites and bulk endpoint generation are being connected to this workspace."}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" asChild>
          <Link href={`/testing/${backendId}/tests`}>Open endpoint tests</Link>
        </Button>
      </EmptyContent>
    </Empty>
  );
}
