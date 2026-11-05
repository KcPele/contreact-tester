"use client";

import { FileUp } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { useFileText } from "@/components/hooks/use-file-text";

type Props = {
  source: ReturnType<typeof useFileText>;
  accept: string;
  placeholder: string;
  label: string;
};

/** File picker plus paste box feeding one text value. */
export function TextSourceField({ source, accept, placeholder, label }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed p-3 text-sm transition-colors hover:bg-muted/40">
        <FileUp className="size-4 text-muted-foreground" />
        <span className="flex-1">{source.fileName ?? label}</span>
        <Input type="file" accept={accept} className="max-w-56" onChange={(event) => void source.readFile(event.target.files?.[0])} />
      </label>
      <Textarea
        value={source.fileName ? `${source.text.slice(0, 2_000)}${source.text.length > 2_000 ? "\n…" : ""}` : source.text}
        onChange={(event) => source.setText(event.target.value)}
        readOnly={Boolean(source.fileName)}
        placeholder={placeholder}
        aria-label={label}
        className="max-h-[40vh] min-h-36 overflow-auto font-mono text-xs"
      />
      {source.error ? <p className="text-xs text-destructive">{source.error}</p> : null}
    </div>
  );
}
