import { BackendsView } from "@/modules/backends/backends-view";
import { GuestBanner } from "@/modules/auth/guest-banner";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "Backends",
  description:
    "Every configured backend, its authentication flow, and its endpoints in one place.",
  path: "/backends", noIndex: true,
});

export default function BackendsPage() {
  return (
    <>
      <GuestBanner />
      <BackendsView />
    </>
  );
}
