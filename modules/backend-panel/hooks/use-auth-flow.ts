"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useAccount, useChainId, useSignMessage } from "wagmi";
import { useModal } from "connectkit";
import { proxyFetch, unwrap } from "@/lib/proxy-client";
import { useAuthStore, type AuthType } from "@/lib/stores/auth-store";
import { logActivity } from "@/lib/stores/activity-store";
import { buildRecord, type PlaceholderContext } from "@/lib/placeholders";

function failureMessage(
  result:
    | { ok: boolean; status: number; data?: unknown }
    | { ok: false; status: 0; error: string },
  fallback: string
) {
  if ("error" in result) return result.error;
  // Validation errors usually carry the specifics at error.message[].
  const detail = unwrap(result.data, "error.message");
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map(String).join("; ");
  }
  if (typeof detail === "string" && detail) return detail;
  const message = unwrap(result.data, "message");
  return typeof message === "string" ? message : `${fallback} (${result.status})`;
}

/**
 * Runs an auth flow's step chain: each step POSTs its placeholder-substituted
 * body, optionally requests a wallet signature of a message from its
 * response, and the token is read from the last response.
 */
export function useAuthChain(profileId: string, flow: AuthType) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { signMessageAsync } = useSignMessage();
  const { setOpen } = useModal();
  const config = useAuthStore((s) => s.profiles[profileId].flows[flow]);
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
          profileId,
        });
        if ("error" in result || !result.ok) {
          // Keep the failed response visible under the step for debugging.
          if (!("error" in result)) setStepResponse(step.id, result.data);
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

      setToken(profileId, token);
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
