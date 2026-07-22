"use client";

import { Copy, Plus, ShieldAlert, ShieldCheck, ShieldOff, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CopyButton } from "@/components/shared/copy-button";
import {
  useAuthStore,
  useBackendProfile,
  type AuthType,
} from "@/lib/stores/auth-store";
import { cn } from "@/lib/utils";
import { AuthChainForm } from "./auth-chain-form";

/**
 * Backend configuration for the CURRENT contract. Backends are named
 * profiles — pick an existing one (shares its auth/token/endpoints),
 * duplicate it as a starting point, or create a fresh one. Editing a
 * profile only affects contracts assigned to it.
 */
export function AuthSection({ contractId }: { contractId?: string }) {
  const profile = useBackendProfile(contractId);
  const profiles = useAuthStore((s) => s.profiles);
  const assignBackend = useAuthStore((s) => s.assignBackend);
  const createProfile = useAuthStore((s) => s.createProfile);
  const renameProfile = useAuthStore((s) => s.renameProfile);
  const removeProfile = useAuthStore((s) => s.removeProfile);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const clearToken = useAuthStore((s) => s.clearToken);

  const profileList = Object.values(profiles);

  function assign(profileId: string) {
    if (contractId) assignBackend(contractId, profileId);
  }

  function addProfile(sourceId?: string) {
    const name = sourceId
      ? `${profiles[sourceId]?.name ?? "Backend"} copy`
      : `Backend ${profileList.length + 1}`;
    assign(createProfile(name, sourceId));
  }

  return (
    <div className="flex flex-col gap-4">
      <h3 className="font-heading text-base font-semibold">Backend</h3>

      <div className="flex flex-col gap-2 rounded-md border border-dashed p-2.5">
        <div className="flex items-center gap-1.5">
          <Select value={profile.id} onValueChange={assign}>
            <SelectTrigger
              className="h-7 min-w-0 flex-1 text-xs"
              aria-label="Backend profile"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {profileList.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="New backend profile"
            title="New backend profile"
            onClick={() => addProfile()}
          >
            <Plus />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Duplicate this backend profile"
            title="Duplicate this profile"
            onClick={() => addProfile(profile.id)}
          >
            <Copy />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Delete this backend profile"
            title="Delete this profile"
            className="text-muted-foreground hover:text-destructive"
            disabled={profileList.length <= 1}
            onClick={() => removeProfile(profile.id)}
          >
            <Trash2 />
          </Button>
        </div>
        <Input
          aria-label="Profile name"
          className="h-7 text-xs"
          value={profile.name}
          onChange={(e) => renameProfile(profile.id, e.target.value)}
        />
        <FieldDescription>
          {contractId
            ? "This contract uses the selected profile — pick another to reuse its auth and endpoints, or duplicate to customize."
            : "Editing the default profile."}
        </FieldDescription>
      </div>

      <Field>
        <FieldLabel htmlFor="auth-base-url">Base URL</FieldLabel>
        <Input
          id="auth-base-url"
          placeholder="https://api.staging.example.com"
          className="font-mono text-xs"
          value={profile.baseUrl}
          onChange={(e) =>
            updateProfile(profile.id, { baseUrl: e.target.value.trim() })
          }
        />
      </Field>

      <div
        className={cn(
          "flex items-center gap-2 rounded-md border px-3 py-2",
          profile.token
            ? profile.tokenExpired
              ? "border-brass/50 bg-brass/5"
              : "border-success/40 bg-success/5"
            : "border-dashed"
        )}
      >
        {profile.token ? (
          profile.tokenExpired ? (
            <ShieldAlert className="size-4 shrink-0 text-brass" />
          ) : (
            <ShieldCheck className="size-4 shrink-0 text-success" />
          )
        ) : (
          <ShieldOff className="size-4 shrink-0 text-muted-foreground" />
        )}
        {profile.token ? (
          <>
            {profile.tokenExpired ? (
              <Badge
                variant="outline"
                className="shrink-0 border-brass/50 text-brass"
              >
                expired
              </Badge>
            ) : null}
            <span className="flex-1 truncate font-mono text-[11px]">
              {profile.token}
            </span>
            <CopyButton value={profile.token} />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Clear token"
              className="text-muted-foreground"
              onClick={() => clearToken(profile.id)}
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

      <Tabs
        value={profile.authType}
        onValueChange={(v) =>
          updateProfile(profile.id, { authType: v as AuthType })
        }
      >
        <TabsList className="w-full">
          <TabsTrigger value="siwe" className="flex-1">
            SIWE
          </TabsTrigger>
          <TabsTrigger value="credentials" className="flex-1">
            Email / Password
          </TabsTrigger>
        </TabsList>
        <TabsContent value="siwe" className="pt-3">
          <AuthChainForm profileId={profile.id} flow="siwe" />
        </TabsContent>
        <TabsContent value="credentials" className="pt-3">
          <AuthChainForm profileId={profile.id} flow="credentials" />
        </TabsContent>
      </Tabs>
    </div>
  );
}
