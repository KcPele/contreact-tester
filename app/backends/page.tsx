import type { Metadata } from "next";
import { BackendsView } from "@/modules/backends/backends-view";
import { GuestBanner } from "@/modules/auth/guest-banner";

export const metadata: Metadata = {
  title: "Backends — Contract Tester",
  description:
    "Every configured backend, its authentication flow, and its endpoints in one place.",
};

export default function BackendsPage() {
  return (
    <>
      <GuestBanner />
      <BackendsView />
    </>
  );
}
