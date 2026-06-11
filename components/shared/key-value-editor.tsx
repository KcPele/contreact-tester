"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Editable key/value rows (request bodies, headers). Values may contain
 * placeholders like {{wallet}} — substitution happens at call time.
 */
export function KeyValueEditor({
  label,
  entries,
  onChange,
  addPlaceholder = "key",
}: {
  label: string;
  entries: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  addPlaceholder?: string;
}) {
  const [newKey, setNewKey] = useState("");

  function setEntry(key: string, value: string) {
    onChange({ ...entries, [key]: value });
  }

  function removeEntry(key: string) {
    const next = { ...entries };
    delete next[key];
    onChange(next);
  }

  function addEntry() {
    const key = newKey.trim();
    if (!key || key in entries) return;
    setEntry(key, "");
    setNewKey("");
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border border-dashed p-3">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {Object.entries(entries).map(([key, value]) => (
        <div key={key} className="flex items-center gap-2">
          <span className="w-32 shrink-0 truncate font-mono text-xs" title={key}>
            {key}
          </span>
          <Input
            aria-label={`${label} ${key}`}
            className="h-7 font-mono text-xs"
            value={value}
            onChange={(e) => setEntry(key, e.target.value)}
          />
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove ${key}`}
            className="shrink-0 text-muted-foreground"
            onClick={() => removeEntry(key)}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <div className="flex items-center gap-2">
        <Input
          aria-label={`Add ${label} field`}
          placeholder={addPlaceholder}
          className="h-7 text-xs"
          value={newKey}
          onChange={(e) => setNewKey(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addEntry()}
        />
        <Button
          variant="outline"
          size="icon-xs"
          aria-label={`Add ${label} entry`}
          className="shrink-0"
          onClick={addEntry}
        >
          <Plus />
        </Button>
      </div>
    </div>
  );
}
