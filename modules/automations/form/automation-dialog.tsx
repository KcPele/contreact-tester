"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { AUTOMATION_TYPE_META, type Automation, type AutomationInput } from "@/lib/automations/types";
import { useAutomationForm } from "../hooks/use-automation-form";
import { DetailsStep } from "./details-step";
import { TypePicker } from "./type-picker";

type Props = {
  trigger: React.ReactNode;
  initial?: Automation;
  saving: boolean;
  onSave: (input: AutomationInput) => Promise<unknown>;
};

/** Two-step create/edit dialog: pick a type, then configure it. */
export function AutomationDialog({ trigger, initial, saving, onSave }: Props) {
  const [open, setOpen] = useState(false);
  const state = useAutomationForm(initial);

  async function save() {
    const input = state.submit();
    if (!input) return;
    try {
      await onSave(input);
      setOpen(false);
      state.reset();
    } catch {
      // toast already shown by the mutation
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) state.reset(); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{state.editing ? "Edit automation" : state.step === "type" ? "New automation" : AUTOMATION_TYPE_META[state.form.type].label}</DialogTitle>
          <DialogDescription>
            {state.step === "type" ? "What should run automatically?" : AUTOMATION_TYPE_META[state.form.type].description}
          </DialogDescription>
        </DialogHeader>
        {state.step === "type" ? <TypePicker onChoose={state.chooseType} /> : <DetailsStep state={state} />}
        {state.error ? <Alert variant="destructive"><AlertDescription>{state.error}</AlertDescription></Alert> : null}
        {state.step === "details" ? (
          <DialogFooter className="gap-2">
            {!state.editing ? <Button variant="ghost" onClick={() => state.setStep("type")}><ArrowLeft /> Back</Button> : null}
            <Button onClick={() => void save()} disabled={saving}>{saving ? <Spinner /> : null} {state.editing ? "Save changes" : "Create automation"}</Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
