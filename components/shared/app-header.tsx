import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { ToolsMenu } from "./tools-menu";
import { WalletManager } from "./wallet-manager";
import { UserMenu } from "@/components/auth/user-menu";
import { OnlineMembersDropdown } from "@/components/live/online-members-dropdown";

export function AppHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-screen-2xl items-center justify-between px-8">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-md border bg-card">
              <FlaskConical className="size-4 text-brass" />
            </span>
            <span className="font-heading text-xl font-semibold tracking-tight">
              Contract Tester
            </span>
          </Link>
          <nav className="flex items-center gap-5 text-sm text-muted-foreground">
            <Link
              href="/dashboard"
              className="transition-colors duration-150 hover:text-foreground"
            >
              Workbench
            </Link>
            <Link
              href="/backends"
              className="transition-colors duration-150 hover:text-foreground"
            >
              Backends
            </Link>
            <Link
              href="/docs"
              className="transition-colors duration-150 hover:text-foreground"
            >
              Docs
            </Link>
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <OnlineMembersDropdown />
          <ToolsMenu />
          <WalletManager />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
