"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/shared/copy-button";
import { FEATURES, STEPS } from "./content";

export function LandingView() {
  return (
    <div className="mx-auto max-w-screen-xl px-8">
      <section className="flex flex-col items-center gap-7 border-x border-dashed px-8 pt-24 pb-20 text-center">
        <p className="animate-in fade-in slide-in-from-bottom-2 text-xs font-medium tracking-[0.3em] text-brass uppercase duration-500">
          For backend &amp; smart-contract teams
        </p>
        <h1 className="animate-in fade-in slide-in-from-bottom-3 max-w-3xl font-heading text-6xl leading-[1.05] font-semibold duration-700">
          Test signatures against contracts before frontend ever sees them.
        </h1>
        <p className="animate-in fade-in slide-in-from-bottom-3 max-w-2xl text-lg text-muted-foreground duration-700">
          Paste an ABI, get an Etherscan-style interaction page. Call your
          backend, drag the signature fields onto the contract inputs, and
          fire the write — one screen, no glue code.
        </p>
        <div className="animate-in fade-in slide-in-from-bottom-4 flex items-center gap-3 duration-700">
          <Button asChild size="lg">
            <Link href="/dashboard">
              Open the workbench
              <ArrowRight data-icon="inline-end" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href="#how-it-works">How it works</Link>
          </Button>
        </div>
      </section>

      <section className="grid grid-cols-3 border-y">
        {FEATURES.map((feature, i) => (
          <div
            key={feature.title}
            className={
              i < 2
                ? "flex flex-col gap-3 border-r p-8"
                : "flex flex-col gap-3 p-8"
            }
          >
            <feature.icon className="size-5 text-brass" />
            <h2 className="font-heading text-xl font-semibold">
              {feature.title}
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {feature.description}
            </p>
          </div>
        ))}
      </section>

      <section
        id="how-it-works"
        className="flex flex-col gap-10 border-x border-dashed px-8 py-20"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <p className="text-xs font-medium tracking-[0.3em] text-brass uppercase">
            How it works
          </p>
          <h2 className="font-heading text-4xl font-semibold">
            Backend to chain in four moves
          </h2>
        </div>
        <ol className="grid grid-cols-4 gap-6">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex flex-col gap-2">
              <span className="font-heading text-5xl text-brass/50">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="font-heading text-lg font-semibold">
                {step.title}
              </h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {step.description}
              </p>
            </li>
          ))}
        </ol>
        <div className="flex justify-center pt-2">
          <Button asChild variant="secondary" size="lg">
            <Link href="/dashboard">
              Register your first contract
              <ArrowRight data-icon="inline-end" />
            </Link>
          </Button>
        </div>
      </section>

      <footer className="flex items-center justify-between border-t py-8 text-xs text-muted-foreground">
        <span>Contract Tester — internal signature workbench</span>
        <span className="flex items-center gap-1.5">
          To support the project, donate to{" "}
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText("0xE56D10CCC8671dC2E2De8e84e6D2b1f5Bdd803d0")}
            className="font-medium text-foreground hover:underline underline-offset-2 cursor-pointer"
            title="Click to copy address"
          >
            kcpele.eth
          </button>
          <span className="text-muted-foreground">or</span>
          <code className="font-mono text-[11px]">0xE56D…03d0</code>
          <CopyButton value="0xE56D10CCC8671dC2E2De8e84e6D2b1f5Bdd803d0" />
        </span>
        <span>BNB Smart Chain · Base Sepolia</span>
      </footer>
    </div>
  );
}
