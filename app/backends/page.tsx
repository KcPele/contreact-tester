import type { Metadata } from "next";
import { BackendsView } from "@/components/backends/backends-view";
import { GuestBanner } from "@/components/auth/guest-banner";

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
