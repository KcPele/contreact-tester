"use client";

import { Separator } from "@/components/ui/separator";
import { AuthSection } from "./auth-section";
import { EndpointList } from "./endpoint-list";

/**
 * Right-hand panel on the contract page: backend auth configuration and the
 * endpoint playground whose responses feed contract inputs via drag & drop.
 */
export function BackendPanel() {
  return (
    <aside className="flex h-fit flex-col gap-5 rounded-xl border bg-sidebar p-5 sticky top-24">
      <AuthSection />
      <Separator />
      <EndpointList />
    </aside>
  );
}
