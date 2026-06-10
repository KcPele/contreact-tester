"use client";

import { PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useSiweAuth, type SiweStep } from "./hooks/use-auth-flow";

const STEP_LABEL: Record<Exclude<SiweStep, "idle">, string> = {
  initiate: "Requesting message…",
  sign: "Sign in your wallet…",
  complete: "Verifying signature…",
};

export function SiweAuthForm() {
  const siwe = useAuthStore((s) => s.siwe);
  const setSiwe = useAuthStore((s) => s.setSiwe);
  const { signIn, step, isConnected } = useSiweAuth();
  const busy = step !== "idle";

  return (
    <FieldGroup>
      <div className="grid grid-cols-2 gap-3">
        <Field>
          <FieldLabel htmlFor="siwe-initiate">Initiate path</FieldLabel>
          <Input
            id="siwe-initiate"
            className="font-mono text-xs"
            value={siwe.initiatePath}
            onChange={(e) => setSiwe({ initiatePath: e.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="siwe-complete">Complete path</FieldLabel>
          <Input
            id="siwe-complete"
            className="font-mono text-xs"
            value={siwe.completePath}
            onChange={(e) => setSiwe({ completePath: e.target.value })}
          />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="siwe-app">App name</FieldLabel>
        <Input
          id="siwe-app"
          value={siwe.appName}
          onChange={(e) => setSiwe({ appName: e.target.value })}
        />
      </Field>
      <Button onClick={signIn} disabled={busy} className="self-start">
        {busy ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <PenLine data-icon="inline-start" />
        )}
        {busy
          ? STEP_LABEL[step as Exclude<SiweStep, "idle">]
          : isConnected
            ? "Sign in with wallet"
            : "Connect wallet to sign in"}
      </Button>
    </FieldGroup>
  );
}
