"use client";

import { ShieldCheck, ShieldAlert, ShieldOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuthStore, type AuthType } from "@/lib/stores/auth-store";
import { AuthChainForm } from "@/modules/backend-panel/auth-chain-form";
import { EndpointList } from "@/modules/backend-panel/endpoint-list";
import { TestCaseManager } from "@/modules/backend-tests/test-case-manager";
import { CollectionImportDialog } from "./collection-import-dialog";
import { SwaggerImportDialog } from "./swagger-import-dialog";

const AUTH_LABELS: Record<AuthType, string> = {
  siwe: "Wallet signature (SIWE)",
  credentials: "Email / password",
};

/**
 * Full editor for one backend profile: identity + base URL, auth flow, token
 * status, and its endpoints. Contract-independent — everything targets the
 * profile id directly, so this is reused unchanged by the Backends page.
 */
export function BackendDetail({ profileId }: { profileId: string }) {
  const profile = useAuthStore((s) => s.profiles[profileId]);
  const renameProfile = useAuthStore((s) => s.renameProfile);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const clearToken = useAuthStore((s) => s.clearToken);

  if (!profile) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Select a backend to configure it.
      </div>
    );
  }

  const tokenBadge = profile.tokenExpired ? (
    <Badge variant="outline" className="border-warning text-warning">
      <ShieldAlert className="size-3" /> token expired
    </Badge>
  ) : profile.token ? (
    <Badge variant="outline" className="border-success text-success">
      <ShieldCheck className="size-3" /> authenticated
    </Badge>
  ) : (
    <Badge variant="outline" className="text-muted-foreground">
      <ShieldOff className="size-3" /> no token
    </Badge>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 rounded-xl border bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <Input
            aria-label="Backend name"
            defaultValue={profile.name}
            key={`${profile.id}-name`}
            className="max-w-xs font-heading text-lg font-semibold"
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (name && name !== profile.name) renameProfile(profile.id, name);
            }}
          />
          <div className="flex items-center gap-2">
            {tokenBadge}
            {profile.token || profile.tokenExpired ? (
              <Button
                variant="outline"
                size="xs"
                onClick={() => clearToken(profile.id)}
              >
                Clear token
              </Button>
            ) : null}
          </div>
        </div>

        <Field>
          <FieldLabel htmlFor={`baseurl-${profile.id}`}>Base URL</FieldLabel>
          <Input
            id={`baseurl-${profile.id}`}
            key={`${profile.id}-baseurl`}
            placeholder="https://api.example.com"
            defaultValue={profile.baseUrl}
            className="font-mono text-sm"
            onBlur={(e) => updateProfile(profile.id, { baseUrl: e.target.value.trim() })}
          />
          <FieldDescription>
            Endpoints entered as a &quot;/path&quot; resolve against this URL.
          </FieldDescription>
        </Field>

        <Field>
          <FieldLabel>Authentication</FieldLabel>
          <Tabs
            value={profile.authType}
            onValueChange={(v) => updateProfile(profile.id, { authType: v as AuthType })}
          >
            <TabsList>
              <TabsTrigger value="siwe">Wallet (SIWE)</TabsTrigger>
              <TabsTrigger value="credentials">Credentials</TabsTrigger>
            </TabsList>
          </Tabs>
          <FieldDescription>{AUTH_LABELS[profile.authType]}</FieldDescription>
        </Field>

        <AuthChainForm profileId={profile.id} flow={profile.authType} />
      </div>

      <div className="rounded-xl border bg-card p-5">
        <EndpointList
          profileId={profile.id}
          headerAction={
            <div className="flex flex-wrap items-center gap-2">
              {profile.specSourceUrl ? (
                <>
                  <span className="hidden text-xs text-muted-foreground lg:inline" title={profile.specSourceUrl}>
                    Spec synced {profile.specSyncedAt ? new Date(profile.specSyncedAt).toLocaleString() : "—"}
                  </span>
                  <SwaggerImportDialog profileId={profile.id} mode="refresh" />
                </>
              ) : null}
              <SwaggerImportDialog profileId={profile.id} />
              <CollectionImportDialog profileId={profile.id} />
            </div>
          }
        />
      </div>

      <TestCaseManager backendId={profile.id} />
    </div>
  );
}
