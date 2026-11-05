import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { ToolsMenu } from "./tools-menu";
import { WalletManager } from "./wallet-manager";
import { PrimaryNav } from "./primary-nav";
import { ThemeToggle } from "./theme-toggle";
import { UserMenu } from "@/modules/auth/user-menu";
import { OnlineMembersDropdown } from "@/components/live/online-members-dropdown";

export function AppHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-screen-2xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 sm:gap-6 lg:gap-8">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-md border bg-card">
              <FlaskConical className="size-4 text-brass" />
            </span>
            <span className="hidden font-heading text-xl font-semibold tracking-tight whitespace-nowrap xl:inline">
              Contract Tester
            </span>
          </Link>
          <PrimaryNav />
        </div>
        <div className="flex items-center gap-2">
          <OnlineMembersDropdown />
          <ThemeToggle className="hidden md:inline-flex" />
          <ToolsMenu />
          <WalletManager />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
