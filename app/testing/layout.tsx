import type { Metadata } from "next";
import { GuestBanner } from "@/modules/auth/guest-banner";

export const metadata: Metadata = {
  title: "Testing — Contract Tester",
  description: "Automated endpoint tests, suites, runs, reports, and AI-assisted testing.",
};

export default function TestingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <GuestBanner />
      {children}
    </>
  );
}
