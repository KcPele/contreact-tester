"use client";

import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ENDPOINT_METHOD_FILTERS, type EndpointMethodFilter } from "./hooks/use-endpoint-filter";

type Props = {
  query: string;
  onQuery: (value: string) => void;
  method: EndpointMethodFilter;
  onMethod: (value: EndpointMethodFilter) => void;
  shown: number;
  total: number;
};

export function EndpointFilterBar({ query, onQuery, method, onMethod, shown, total }: Props) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <div className="relative flex-1">
        <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Search endpoints by name or path…" className="pl-8" aria-label="Search endpoints" />
      </div>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by method">
        {ENDPOINT_METHOD_FILTERS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={method === value}
            onClick={() => onMethod(value)}
            className={cn(
              "rounded-md border px-2 py-1 font-mono text-[11px] transition-colors",
              method === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
            )}
          >
            {value}
          </button>
        ))}
        <span className="ml-1 text-xs text-muted-foreground tabular-nums">{shown}/{total}</span>
      </div>
    </div>
  );
}
