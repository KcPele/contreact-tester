"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useAccount, useChainId, useSignMessage } from "wagmi";
import { useModal } from "connectkit";
import { proxyFetch, unwrap } from "@/lib/proxy-client";
import { useAuthStore } from "@/lib/stores/auth-store";
import { logActivity } from "@/lib/stores/activity-store";
import { getPath } from "@/lib/utils";

function failureMessage(result: { ok: boolean; status: number; data?: unknown } | { ok: false; status: 0; error: string }, fallback: string) {
  if ("error" in result) return result.error;
  const message = unwrap(result.data, "message");
  return typeof message === "string" ? message : `${fallback} (${result.status})`;
}

type PlaceholderContext = {
  scalars: Record<string, string | number>;
  /** Responses of already-executed steps, in current order (1-based). */
  stepResponses: unknown[];
};

function resolvePlaceholder(
  key: string,
  ctx: PlaceholderContext
): string | number | undefined {
  const stepRef = key.match(/^step(\d+)\.(.+)$/);
  if (stepRef) {
    const value = getPath(
      ctx.stepResponses[Number(stepRef[1]) - 1],
      stepRef[2]
    );
    if (value === undefined || value === null) return undefined;
    return typeof value === "number" ? value : String(value);
  }
  return ctx.scalars[key];
}

/** Replace {{placeholders}}; a value that IS one placeholder keeps its type. */
function substitute(value: string, ctx: PlaceholderContext): string | number {
  const exact = value.match(/^\{\{([\w.]+)\}\}$/);
  if (exact) {
    const resolved = resolvePlaceholder(exact[1], ctx);
    if (resolved !== undefined) return resolved;
  }
  return value.replace(/\{\{([\w.]+)\}\}/g, (m, key: string) => {
    const resolved = resolvePlaceholder(key, ctx);
    return resolved === undefined ? m : String(resolved);
  });
}

function buildBody(
  template: Record<string, string>,
  ctx: PlaceholderContext
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(template)) {
    out[key] = substitute(value, ctx);
  }
  return out;
}

function buildHeaders(
  template: Record<string, string>,
  ctx: PlaceholderContext
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(template)) {
    out[key] = String(substitute(value, ctx));
  }
  return out;
}

export function useSiweAuth() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { signMessageAsync } = useSignMessage();
  const { setOpen } = useModal();
  const siwe = useAuthStore((s) => s.siwe);
  const fingerprint = useAuthStore((s) => s.fingerprint);
  const setToken = useAuthStore((s) => s.setToken);
  const setStepResponse = useAuthStore((s) => s.setStepResponse);
  /** Progress label while signing in, null when idle. */
  const [status, setStatus] = useState<string | null>(null);

  async function signIn() {
    if (!isConnected || !address) {
      setOpen(true);
      return;
    }
    if (siwe.steps.length === 0) {
      toast.error("Add at least one auth step.");
      return;
    }
    try {
      const ctx: PlaceholderContext = {
        scalars: { wallet: address, chainId, fingerprint },
        stepResponses: [],
      };

      let lastResponse: unknown;
      for (let i = 0; i < siwe.steps.length; i++) {
        const step = siwe.steps[i];
        setStatus(`Step ${i + 1}/${siwe.steps.length}: ${step.name}…`);
        const result = await proxyFetch({
          url: step.path,
          method: "POST",
          body: buildBody(step.body, ctx),
          headers: buildHeaders(siwe.headers, ctx),
          auth: false,
        });
        if ("error" in result || !result.ok) {
          throw new Error(failureMessage(result, `${step.name} failed`));
        }
        ctx.stepResponses[i] = result.data;
        setStepResponse(step.id, result.data);
        lastResponse = result.data;

        if (step.sign) {
          const message = unwrap(result.data, step.messagePath);
          if (typeof message !== "string") {
            throw new Error(
              `No message found at "${step.messagePath}" in the ${step.name} response.`
            );
          }
          setStatus(`Sign in your wallet…`);
          const signature = await signMessageAsync({ message });
          ctx.scalars.signature = signature;
          ctx.scalars.message = message;
        }
      }

      const token = unwrap(lastResponse, siwe.tokenPath);
      if (typeof token !== "string") {
        throw new Error(
          `No token found at "${siwe.tokenPath}" in the final response.`
        );
      }

      setToken(token);
      logActivity({ kind: "auth", label: "Wallet sign-in", detail: { address, steps: siwe.steps.length }, ok: true });
      toast.success("Signed in — token saved.");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logActivity({ kind: "auth", label: "Wallet sign-in", detail: message, ok: false });
      toast.error(message);
    } finally {
      setStatus(null);
    }
  }

  return { signIn, status, isConnected };
}

export function useCredentialsAuth() {
  const credentials = useAuthStore((s) => s.credentials);
  const setToken = useAuthStore((s) => s.setToken);
  const [isLoading, setIsLoading] = useState(false);
  const [lastResponse, setLastResponse] = useState<unknown>(undefined);

  async function signIn() {
    setIsLoading(true);
    setLastResponse(undefined);
    try {
      const result = await proxyFetch({
        url: credentials.path,
        method: "POST",
        body: credentials.fields,
        auth: false,
      });
      if ("error" in result) throw new Error(result.error);
      setLastResponse(result.data);
      if (!result.ok) {
        throw new Error(failureMessage(result, "Login failed"));
      }
      const token = getPath(result.data, credentials.tokenPath);
      if (typeof token !== "string") {
        throw new Error(
          `No token at "${credentials.tokenPath}" — click the token field in the response below to set the path.`
        );
      }
      setToken(token);
      logActivity({ kind: "auth", label: "Credentials sign-in", detail: { path: credentials.path }, ok: true });
      toast.success("Signed in — token saved.");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logActivity({ kind: "auth", label: "Credentials sign-in", detail: message, ok: false });
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }

  return { signIn, isLoading, lastResponse };
}
