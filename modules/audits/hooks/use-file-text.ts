"use client";

import { useState } from "react";

const MAX_BYTES = 5 * 1024 * 1024;

/** Text from a pasted value or a chosen file, capped at 5 MB. */
export function useFileText() {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function readFile(file?: File) {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError("The file is larger than 5 MB.");
      return;
    }
    setText(await file.text());
    setFileName(file.name);
    setError(null);
  }

  return {
    text,
    setText: (value: string) => { setText(value); setFileName(null); setError(null); },
    fileName,
    error,
    setError,
    readFile,
  };
}
