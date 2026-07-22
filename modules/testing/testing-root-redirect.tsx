"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useAuthStore } from "@/lib/stores/auth-store";

export function TestingRootRedirect() {
  const router = useRouter();
  const hydrated = useHydrated();
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);

  useEffect(() => {
    if (hydrated) router.replace(`/testing/${defaultProfileId}/tests`);
  }, [defaultProfileId, hydrated, router]);

  return (
    <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" /> Opening automated tests…
    </div>
  );
}
