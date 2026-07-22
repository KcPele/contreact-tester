"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { checkAuth } from "@/lib/stores/sync/is-logged-in";

export function GuestBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    checkAuth().then(({ loggedIn }) => {
      setVisible(!loggedIn);
    });
  }, []);

  if (!visible) return null;

  return (
    <div className="border-b bg-brass/5 px-4 py-2 text-center text-sm">
      <span className="text-muted-foreground">
        Your data is stored locally.{" "}
        <a href="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
          Sign in
        </a>{" "}
        to share with your team.
      </span>
      <Button
        variant="ghost"
        size="icon-xs"
        className="ml-2 text-muted-foreground"
        onClick={() => setVisible(false)}
        aria-label="Dismiss"
      >
        <X className="size-3" />
      </Button>
    </div>
  );
}
