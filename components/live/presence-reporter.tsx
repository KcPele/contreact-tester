"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useLiveSessionStore } from "@/lib/stores/live-session-store";
import { syncHeaders } from "@/lib/stores/sync/client-id";

/** Reports the current route so teammates can "go to your page". */
export function PresenceReporter() {
  const pathname = usePathname();
  const myUserId = useLiveSessionStore((s) => s.myUserId);

  useEffect(() => {
    if (!myUserId || !pathname) return;
    fetch("/api/presence", {
      method: "POST",
      headers: syncHeaders(),
      body: JSON.stringify({ route: pathname }),
    }).catch(() => {});
  }, [pathname, myUserId]);

  return null;
}
