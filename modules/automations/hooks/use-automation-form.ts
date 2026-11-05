"use client";

import { useState } from "react";
import type { Automation, AutomationInput } from "@/lib/automations/types";
import { buildAutomationInput, emptyForm, formFromAutomation, type AutomationForm } from "../utils/form-model";

/** Form state for creating or editing an automation. */
export function useAutomationForm(initial?: Automation) {
  const [form, setForm] = useState<AutomationForm>(() => (initial ? formFromAutomation(initial) : emptyForm()));
  const [step, setStep] = useState<"type" | "details">(initial ? "details" : "type");
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof AutomationForm>(key: K, value: AutomationForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setError(null);
  }

  function chooseType(type: AutomationForm["type"]) {
    setForm((current) => ({ ...emptyForm(type), name: current.name }));
    setStep("details");
  }

  function submit(): AutomationInput | null {
    const result = buildAutomationInput(form);
    if (!result.ok) {
      setError(result.error);
      return null;
    }
    return result.input;
  }

  function reset() {
    setForm(initial ? formFromAutomation(initial) : emptyForm());
    setStep(initial ? "details" : "type");
    setError(null);
  }

  return { form, set, step, setStep, chooseType, submit, error, reset, editing: Boolean(initial) };
}

export type AutomationFormState = ReturnType<typeof useAutomationForm>;
