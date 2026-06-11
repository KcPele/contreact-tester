"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useAccount, useChainId, useSignMessage } from "wagmi";
import { useModal } from "connectkit";
import { proxyFetch, unwrap } from "@/lib/proxy-client";
import { useAuthStore, type AuthType } from "@/lib/stores/auth-store";
import { logActivity } from "@/lib/stores/activity-store";
import { getPath } from "@/lib/utils";

function failureMessage(
  result:
    | { ok: boolean; status: number; data?: unknown }
    | { ok: false; status: 0; error: string },
  fallback: string
) {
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

function buildRecord(
  template: Record<string, string>,
  ctx: PlaceholderContext,
  stringly: false
): Record<string, unknown>;
function buildRecord(
  template: Record<string, string>,
  ctx: PlaceholderContext,
  stringly: true
): Record<string, string>;
function buildRecord(
  template: Record<string, string>,
  ctx: PlaceholderContext,
  stringly: boolean
) {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(template)) {
    const substituted = substitute(value, ctx);
    out[key] = stringly ? String(substituted) : substituted;
  }
  return out;
}

/**
 * Runs an auth flow's step chain: each step POSTs its placeholder-substituted
 * body, optionally requests a wallet signature of a message from its
 * response, and the token is read from the last response.
 */
export function useAuthChain(flow: AuthType) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { signMessageAsync } = useSignMessage();
  const { setOpen } = useModal();
  const config = useAuthStore((s) => s.flows[flow]);
  const fingerprint = useAuthStore((s) => s.fingerprint);
  const setToken = useAuthStore((s) => s.setToken);
  const setStepResponse = useAuthStore((s) => s.setStepResponse);
  /** Progress label while signing in, null when idle. */
  const [status, setStatus] = useState<string | null>(null);

  const needsWallet = flow === "siwe" || config.steps.some((s) => s.sign);

  async function signIn() {
    if (needsWallet && (!isConnected || !address)) {
      setOpen(true);
      return;
    }
    if (config.steps.length === 0) {
      toast.error("Add at least one auth step.");
      return;
    }
    const label = flow === "siwe" ? "Wallet sign-in" : "Credentials sign-in";
    try {
      const ctx: PlaceholderContext = {
        scalars: { fingerprint, chainId },
        stepResponses: [],
      };
      if (address) ctx.scalars.wallet = address;

      let lastResponse: unknown;
      for (let i = 0; i < config.steps.length; i++) {
        const step = config.steps[i];
        setStatus(`Step ${i + 1}/${config.steps.length}: ${step.name}…`);
        const result = await proxyFetch({
          url: step.path,
          method: "POST",
          body: buildRecord(step.body, ctx, false),
          headers: buildRecord(config.headers, ctx, true),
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
          setStatus("Sign in your wallet…");
          const signature = await signMessageAsync({ message });
          ctx.scalars.signature = signature;
          ctx.scalars.message = message;
        }
      }

      const token = unwrap(lastResponse, config.tokenPath);
      if (typeof token !== "string") {
        throw new Error(
          `No token found at "${config.tokenPath}" in the final response.`
        );
      }

      setToken(token);
      logActivity({
        kind: "auth",
        label,
        detail: { steps: config.steps.length, address },
        ok: true,
      });
      toast.success("Signed in — token saved.");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logActivity({ kind: "auth", label, detail: message, ok: false });
      toast.error(message);
    } finally {
      setStatus(null);
    }
  }

  return { signIn, status, isConnected, needsWallet };
}
