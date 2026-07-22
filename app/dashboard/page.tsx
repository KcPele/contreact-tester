import { DashboardView } from "@/modules/dashboard/dashboard-view";
import { GuestBanner } from "@/modules/auth/guest-banner";

export default function DashboardPage() {
  return (
    <>
      <GuestBanner />
      <DashboardView />
    </>
  );
}
