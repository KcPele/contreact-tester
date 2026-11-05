"use client";

import { Sparkles } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { AUDIT_FRAMEWORKS } from "@/lib/audit/ai/insights-schema";
import type { AuditReport } from "@/lib/audit/types";
import { useAuditInsights, type AuditFramework } from "../hooks/use-audit-insights";
import { AiInsightsResult } from "./ai-insights-result";

export function AiInsightsPanel({ report }: { report: AuditReport }) {
  const insights = useAuditInsights(report);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Sparkles className="size-4 text-brass" /> AI security review</CardTitle>
        <CardDescription>Executive summary, prioritised fix plan and code for your stack. Only titles and details are sent — never evidence or credentials.</CardDescription>
        <CardAction className="flex flex-col gap-2 sm:flex-row">
          <Select value={insights.framework} onValueChange={(value) => insights.setFramework(value as AuditFramework)}>
            <SelectTrigger className="w-40" aria-label="Framework for fixes"><SelectValue /></SelectTrigger>
            <SelectContent>
              {AUDIT_FRAMEWORKS.map((framework) => <SelectItem key={framework} value={framework}>{framework}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button onClick={insights.generate} disabled={insights.isPending}>
            {insights.isPending ? <Spinner /> : <Sparkles />} {insights.data ? "Regenerate" : "Generate"}
          </Button>
        </CardAction>
      </CardHeader>
      {insights.error || insights.data ? (
        <CardContent>
          {insights.error ? (
            <Alert variant="destructive"><AlertDescription>{insights.error.message}</AlertDescription></Alert>
          ) : insights.data ? (
            <AiInsightsResult output={insights.data.output} model={insights.data.model} report={report} />
          ) : null}
        </CardContent>
      ) : null}
    </Card>
  );
}
