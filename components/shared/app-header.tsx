import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { WalletButton } from "./wallet-button";

export function AppHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-screen-2xl items-center justify-between px-8">
        <Link href="/" className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-md border bg-card">
            <FlaskConical className="size-4 text-brass" />
          </span>
          <span className="font-heading text-xl font-semibold tracking-tight">
            Contract Tester
          </span>
        </Link>
        <WalletButton />
      </div>
    </header>
  );
}
