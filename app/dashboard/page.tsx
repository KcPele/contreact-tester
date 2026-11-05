import { DashboardView } from "@/modules/dashboard/dashboard-view";
import { GuestBanner } from "@/modules/auth/guest-banner";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "Dashboard",
  description:
    "Your contracts, backends, audits and recent activity at a glance.",
  path: "/dashboard", noIndex: true,
});

export default function DashboardPage() {
  return (
    <>
      <GuestBanner />
      <DashboardView />
    </>
  );
}
