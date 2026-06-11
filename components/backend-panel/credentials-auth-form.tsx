"use client";

import { useState } from "react";
import { KeyRound, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useCredentialsAuth } from "./hooks/use-auth-flow";
import { ValueTree } from "@/components/shared/value-tree";

export function CredentialsAuthForm() {
  const credentials = useAuthStore((s) => s.credentials);
  const setCredentials = useAuthStore((s) => s.setCredentials);
  const { signIn, isLoading, lastResponse } = useCredentialsAuth();
  const [newKey, setNewKey] = useState("");

  function setField(key: string, value: string) {
    setCredentials({ fields: { ...credentials.fields, [key]: value } });
  }

  function removeField(key: string) {
    const next = { ...credentials.fields };
    delete next[key];
    setCredentials({ fields: next });
  }

  function addField() {
    const key = newKey.trim();
    if (!key || key in credentials.fields) return;
    setField(key, "");
    setNewKey("");
  }

  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="cred-path">Login path</FieldLabel>
        <Input
          id="cred-path"
          className="font-mono text-xs"
          value={credentials.path}
          onChange={(e) => setCredentials({ path: e.target.value })}
        />
      </Field>

      {Object.entries(credentials.fields).map(([key, value]) => (
        <Field key={key}>
          <div className="flex items-center justify-between">
            <FieldLabel htmlFor={`cred-${key}`}>{key}</FieldLabel>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Remove ${key} field`}
              className="text-muted-foreground"
              onClick={() => removeField(key)}
            >
              <Trash2 />
            </Button>
          </div>
          <Input
            id={`cred-${key}`}
            type={key.toLowerCase().includes("password") ? "password" : "text"}
            value={value}
            onChange={(e) => setField(key, e.target.value)}
          />
        </Field>
      ))}

      <div className="flex items-end gap-2">
        <Field className="flex-1">
          <FieldLabel htmlFor="cred-new-field">Add body field</FieldLabel>
          <Input
            id="cred-new-field"
            placeholder="otp"
            value={newKey}
            onChange={(e) => setNewKey(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addField()}
          />
        </Field>
        <Button variant="outline" size="icon" aria-label="Add field" onClick={addField}>
          <Plus />
        </Button>
      </div>

      <Field>
        <FieldLabel htmlFor="cred-token-path">Token path</FieldLabel>
        <Input
          id="cred-token-path"
          className="font-mono text-xs"
          value={credentials.tokenPath}
          onChange={(e) => setCredentials({ tokenPath: e.target.value })}
        />
        <FieldDescription>
          Where the token lives in the login response — or click it below
          after signing in.
        </FieldDescription>
      </Field>

      <Button onClick={signIn} disabled={isLoading} className="self-start">
        {isLoading ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <KeyRound data-icon="inline-start" />
        )}
        Sign in
      </Button>

      {lastResponse !== undefined ? (
        <div className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">
            Login response — click the token field to set the path:
          </p>
          <ValueTree
            source={{ kind: "endpoint", sourceId: "__auth" }}
            data={lastResponse}
            includeBranches={false}
            onLeafClick={(leaf) => {
              if (typeof leaf.value === "string") {
                setCredentials({ tokenPath: leaf.path });
              }
            }}
          />
        </div>
      ) : null}
    </FieldGroup>
  );
}
