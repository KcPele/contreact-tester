"use client";

import { ShieldCheck, ShieldOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CopyButton } from "@/components/shared/copy-button";
import { useAuthStore, type AuthType } from "@/lib/stores/auth-store";
import { cn } from "@/lib/utils";
import { SiweAuthForm } from "./siwe-auth-form";
import { CredentialsAuthForm } from "./credentials-auth-form";

export function AuthSection() {
  const baseUrl = useAuthStore((s) => s.baseUrl);
  const setBaseUrl = useAuthStore((s) => s.setBaseUrl);
  const authType = useAuthStore((s) => s.authType);
  const setAuthType = useAuthStore((s) => s.setAuthType);
  const token = useAuthStore((s) => s.token);
  const clearToken = useAuthStore((s) => s.clearToken);

  return (
    <div className="flex flex-col gap-4">
      <h3 className="font-heading text-base font-semibold">Backend</h3>

      <Field>
        <FieldLabel htmlFor="auth-base-url">Base URL</FieldLabel>
        <Input
          id="auth-base-url"
          placeholder="https://api.staging.example.com"
          className="font-mono text-xs"
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
        />
      </Field>

      <div
        className={cn(
          "flex items-center gap-2 rounded-md border px-3 py-2",
          token ? "border-success/40 bg-success/5" : "border-dashed"
        )}
      >
        {token ? (
          <ShieldCheck className="size-4 shrink-0 text-success" />
        ) : (
          <ShieldOff className="size-4 shrink-0 text-muted-foreground" />
        )}
        {token ? (
          <>
            <span className="flex-1 truncate font-mono text-[11px]">
              {token}
            </span>
            <CopyButton value={token} />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Clear token"
              className="text-muted-foreground"
              onClick={clearToken}
            >
              <X />
            </Button>
          </>
        ) : (
          <span className="text-xs text-muted-foreground">
            Not authenticated — protected endpoints will be sent without a
            token.
          </span>
        )}
      </div>

      <Tabs value={authType} onValueChange={(v) => setAuthType(v as AuthType)}>
        <TabsList className="w-full">
          <TabsTrigger value="siwe" className="flex-1">
            SIWE
          </TabsTrigger>
          <TabsTrigger value="credentials" className="flex-1">
            Email / Password
          </TabsTrigger>
        </TabsList>
        <TabsContent value="siwe" className="pt-3">
          <SiweAuthForm />
        </TabsContent>
        <TabsContent value="credentials" className="pt-3">
          <CredentialsAuthForm />
        </TabsContent>
      </Tabs>
    </div>
  );
}
