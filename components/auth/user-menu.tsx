"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, User, Users, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { checkAuth, resetAuthState, type AuthState } from "@/lib/stores/sync/is-logged-in";

export function UserMenu() {
  const router = useRouter();
  const [auth, setAuth] = useState<AuthState>({ loggedIn: false, email: null });

  useEffect(() => {
    checkAuth().then(setAuth);
  }, []);

  if (!auth.loggedIn) {
    return (
      <Button variant="ghost" size="sm" asChild>
        <a href="/login">Sign in</a>
      </Button>
    );
  }

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    resetAuthState();
    // Full reload tears down the SSE connection and sync subscriptions —
    // a client-side navigation would leave them running against a dead
    // session.
    window.location.assign("/login");
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="User menu">
          <User />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <span className="truncate text-xs text-muted-foreground">
            {auth.email}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => router.push("/team")}>
          <Users /> Team settings
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => router.push("/team")}>
          <KeyRound /> Change password
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={handleSignOut}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
