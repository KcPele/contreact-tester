"use client";

import { useMemo } from "react";
import type {
  ExtractionValueType,
  ResponseExtraction,
} from "@/lib/testing/extraction";
import { parseResponseExtraction } from "@/lib/testing/workflow-definitions";

export function useTestWorkflowExtractions(
  extractions: ResponseExtraction[],
  onChange: (extractions: ResponseExtraction[]) => void
) {
  const duplicateNames = useMemo(() => new Set(
    extractions
      .map((item) => item.variable)
      .filter((name, index, all) => name && all.indexOf(name) !== index)
  ), [extractions]);

  function add() {
    onChange([...extractions, {
      id: crypto.randomUUID(),
      variable: "",
      source: { kind: "body", path: "data.value" },
      secret: false,
    }]);
  }

  function update(id: string, patch: Partial<ResponseExtraction>) {
    onChange(extractions.map((item) => item.id === id
      ? { ...item, ...patch } as ResponseExtraction
      : item));
  }

  function remove(id: string) {
    onChange(extractions.filter((item) => item.id !== id));
  }

  function setSource(id: string, kind: "body" | "header") {
    update(id, {
      source: kind === "body"
        ? { kind, path: "data.value" }
        : { kind, name: "x-request-id" },
      valueType: kind === "header" ? "string" : undefined,
    });
  }

  function setSourceValue(extraction: ResponseExtraction, value: string) {
    update(extraction.id, {
      source: extraction.source.kind === "body"
        ? { kind: "body", path: value }
        : { kind: "header", name: value },
    });
  }

  function setValueType(id: string, value: string) {
    update(id, {
      valueType: value === "auto" ? undefined : value as ExtractionValueType,
    });
  }

  return {
    add,
    update,
    remove,
    setSource,
    setSourceValue,
    setValueType,
    duplicateNames,
    validation: (extraction: ResponseExtraction) => parseResponseExtraction(extraction),
  };
}
