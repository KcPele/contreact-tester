"use client";

import { CopyButton } from "@/components/shared/copy-button";
import { SITE } from "@/lib/seo/site";
import { DONATION } from "./content";

export function LandingFooter() {
  return (
    <footer className="flex flex-col items-center gap-4 border-t py-8 text-center text-xs text-muted-foreground lg:flex-row lg:justify-between lg:text-left">
      <span>
        {SITE.name} — {SITE.tagline}
      </span>
      <span className="flex flex-wrap items-center justify-center gap-1.5">
        To support the project, donate to{" "}
        <button
          type="button"
          onClick={() => navigator.clipboard.writeText(DONATION.address)}
          className="cursor-pointer font-medium text-foreground underline-offset-2 hover:underline"
          title="Click to copy address"
        >
          {DONATION.ens}
        </button>
        <span>or</span>
        <code className="font-mono text-[11px]">{DONATION.short}</code>
        <CopyButton value={DONATION.address} />
      </span>
      <span>BNB Smart Chain · Base Sepolia</span>
    </footer>
  );
}
