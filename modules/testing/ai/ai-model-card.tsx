"use client";

import { Bot, Check, Wrench } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import type { BrowserAiModel } from "./use-ai-model-catalogue";

function compactNumber(value: number): string {
  return new Intl.NumberFormat("en", { notation: "compact" }).format(value);
}

function price(value: number | null): string {
  return value === null ? "pricing unavailable" : `$${value.toFixed(2)}/1M`;
}

export function AiModelCard({
  model,
  selected,
  onSelect,
}: {
  model: BrowserAiModel;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <Card className={selected ? "border-foreground" : undefined}>
      <CardHeader>
        <CardTitle className="flex min-w-0 items-center gap-2">
          <Bot className="size-4 shrink-0" />
          <span className="truncate">{model.name}</span>
        </CardTitle>
        <p className="truncate font-mono text-xs text-muted-foreground">{model.id}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="outline">{compactNumber(model.contextLength)} context</Badge>
          <Badge variant="outline">structured JSON</Badge>
          {model.capabilities.tools ? (
            <Badge variant="outline"><Wrench /> tools</Badge>
          ) : null}
        </div>
        <p className="line-clamp-3 text-sm text-muted-foreground">
          {model.description || "No model description was supplied."}
        </p>
        <p className="text-xs text-muted-foreground">
          Prompt {price(model.pricing.promptUsdPerMillionTokens)} · Output {price(model.pricing.completionUsdPerMillionTokens)}
        </p>
      </CardContent>
      <CardFooter className="justify-end">
        <Button size="sm" variant={selected ? "secondary" : "outline"} onClick={onSelect}>
          {selected ? <Check data-icon="inline-start" /> : null}
          {selected ? "Selected" : "Select model"}
        </Button>
      </CardFooter>
    </Card>
  );
}
