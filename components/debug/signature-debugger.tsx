"use client";

import { useState } from "react";
import {
  isAddress,
  isAddressEqual,
  recoverAddress,
  recoverMessageAddress,
  serializeSignature,
  type Address,
  type Hex,
} from "viem";
import { ShieldCheck, ShieldX, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Spinner } from "@/components/ui/spinner";
import { CopyButton } from "@/components/shared/copy-button";

/**
 * Recover the signer from a signature and compare against the expected
 * backend signer — the fastest way to explain "invalid signature" reverts.
 */
export function SignatureDebugger({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [mode, setMode] = useState<"message" | "digest">("message");
  const [message, setMessage] = useState("");
  const [digest, setDigest] = useState("");
  const [signature, setSignature] = useState("");
  const [v, setV] = useState("");
  const [r, setR] = useState("");
  const [s, setS] = useState("");
  const [expected, setExpected] = useState("");
  const [recovered, setRecovered] = useState<Address | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function composeSignature(): Hex {
    const sig = signature.trim();
    if (sig) return sig as Hex;
    if (!r.trim() || !s.trim() || !v.trim()) {
      throw new Error("Provide a full signature, or v + r + s.");
    }
    const vNum = Number(v.trim());
    const yParity = vNum === 0 || vNum === 1 ? vNum : vNum - 27;
    return serializeSignature({
      r: r.trim() as Hex,
      s: s.trim() as Hex,
      yParity,
    });
  }

  async function recover() {
    setBusy(true);
    setError(null);
    setRecovered(null);
    try {
      const sig = composeSignature();
      const address =
        mode === "message"
          ? await recoverMessageAddress({ message, signature: sig })
          : await recoverAddress({
              hash: digest.trim() as Hex,
              signature: sig,
            });
      setRecovered(address);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const matches =
    recovered && isAddress(expected.trim())
      ? isAddressEqual(recovered, expected.trim() as Address)
      : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            Signature debugger
          </DialogTitle>
          <DialogDescription>
            Recover the signer and compare it with the address your contract
            expects.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={mode} onValueChange={(value) => setMode(value as typeof mode)}>
          <TabsList className="w-full">
            <TabsTrigger value="message" className="flex-1">
              Signed message
            </TabsTrigger>
            <TabsTrigger value="digest" className="flex-1">
              Raw digest
            </TabsTrigger>
          </TabsList>
          <TabsContent value="message" className="pt-3">
            <Field>
              <FieldLabel htmlFor="sig-message">Original message</FieldLabel>
              <Textarea
                id="sig-message"
                placeholder="The exact string that was signed (personal_sign)"
                className="min-h-20 font-mono text-xs"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </Field>
          </TabsContent>
          <TabsContent value="digest" className="pt-3">
            <Field>
              <FieldLabel htmlFor="sig-digest">32-byte digest</FieldLabel>
              <Input
                id="sig-digest"
                placeholder="0x… (e.g. an EIP-712 hash)"
                className="font-mono text-xs"
                value={digest}
                onChange={(e) => setDigest(e.target.value)}
              />
              <FieldDescription>
                For EIP-712 flows, paste the typed-data hash the backend
                signed.
              </FieldDescription>
            </Field>
          </TabsContent>
        </Tabs>

        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="sig-full">Signature (65-byte hex)</FieldLabel>
            <Input
              id="sig-full"
              placeholder="0x… — or fill v / r / s below"
              className="font-mono text-xs"
              value={signature}
              onChange={(e) => setSignature(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-[5rem_1fr_1fr] gap-2">
            <Field>
              <FieldLabel htmlFor="sig-v">v</FieldLabel>
              <Input
                id="sig-v"
                placeholder="27"
                className="font-mono text-xs"
                value={v}
                onChange={(e) => setV(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="sig-r">r</FieldLabel>
              <Input
                id="sig-r"
                placeholder="0x…"
                className="font-mono text-xs"
                value={r}
                onChange={(e) => setR(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="sig-s">s</FieldLabel>
              <Input
                id="sig-s"
                placeholder="0x…"
                className="font-mono text-xs"
                value={s}
                onChange={(e) => setS(e.target.value)}
              />
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="sig-expected">
              Expected signer (optional)
            </FieldLabel>
            <Input
              id="sig-expected"
              placeholder="0x… backend signer address"
              className="font-mono text-xs"
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
            />
          </Field>

          <Button onClick={recover} disabled={busy} className="self-start">
            {busy ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <Search data-icon="inline-start" />
            )}
            Recover signer
          </Button>

          {recovered ? (
            <div className="flex items-center gap-2 rounded-md border bg-muted px-3 py-2">
              <span className="flex-1 truncate font-mono text-xs">
                {recovered}
              </span>
              <CopyButton value={recovered} />
              {matches === true ? (
                <Badge className="border-success/40 bg-success/10 text-success">
                  <ShieldCheck className="size-3" /> match
                </Badge>
              ) : matches === false ? (
                <Badge variant="destructive">
                  <ShieldX className="size-3" /> mismatch
                </Badge>
              ) : null}
            </div>
          ) : null}
          {error ? (
            <p className="font-mono text-xs break-all text-destructive">
              {error}
            </p>
          ) : null}
        </FieldGroup>
      </DialogContent>
    </Dialog>
  );
}
