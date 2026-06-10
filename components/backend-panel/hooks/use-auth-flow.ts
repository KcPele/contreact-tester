"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useAccount, useChainId, useSignMessage } from "wagmi";
import { useModal } from "connectkit";
import { proxyFetch, unwrap } from "@/lib/proxy-client";
import { useAuthStore } from "@/lib/stores/auth-store";
import { getPath } from "@/lib/utils";

export type SiweStep = "idle" | "initiate" | "sign" | "complete";

function failureMessage(result: { ok: boolean; status: number; data?: unknown } | { ok: false; status: 0; error: string }, fallback: string) {
  if ("error" in result) return result.error;
  const message = unwrap(result.data, "message");
  return typeof message === "string" ? message : `${fallback} (${result.status})`;
}

export function useSiweAuth() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { signMessageAsync } = useSignMessage();
  const { setOpen } = useModal();
  const siwe = useAuthStore((s) => s.siwe);
  const setToken = useAuthStore((s) => s.setToken);
  const [step, setStep] = useState<SiweStep>("idle");

  async function signIn() {
    if (!isConnected || !address) {
      setOpen(true);
      return;
    }
    try {
      setStep("initiate");
      const initiate = await proxyFetch({
        url: siwe.initiatePath,
        method: "POST",
        body: { walletAddress: address, appName: siwe.appName },
        auth: false,
      });
      if ("error" in initiate || !initiate.ok) {
        throw new Error(failureMessage(initiate, "Initiate failed"));
      }
      const message = unwrap(initiate.data, "data.messageToSign");
      if (typeof message !== "string") {
        throw new Error("No messageToSign found in the initiate response.");
      }

      setStep("sign");
      const signature = await signMessageAsync({ message });

      setStep("complete");
      const complete = await proxyFetch({
        url: siwe.completePath,
        method: "POST",
        body: { walletAddress: address, signature, chainId },
        auth: false,
      });
      if ("error" in complete || !complete.ok) {
        throw new Error(failureMessage(complete, "Complete failed"));
      }
      const token = unwrap(complete.data, "data.token");
      if (typeof token !== "string") {
        throw new Error("No token found in the complete response.");
      }

      setToken(token);
      toast.success("Signed in — token saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setStep("idle");
    }
  }

  return { signIn, step, isConnected };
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
      toast.success("Signed in — token saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setIsLoading(false);
    }
  }

  return { signIn, isLoading, lastResponse };
}
