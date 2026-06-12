import { DashboardView } from "@/components/dashboard/dashboard-view";
import { GuestBanner } from "@/components/auth/guest-banner";

export default function DashboardPage() {
  return (
    <>
      <GuestBanner />
      <DashboardView />
    </>
  );
}
