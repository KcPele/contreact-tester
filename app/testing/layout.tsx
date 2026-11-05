import { GuestBanner } from "@/modules/auth/guest-banner";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "Testing",
  description:
    "Automated endpoint tests, suites, runs, reports, and AI-assisted testing.",
  path: "/testing", noIndex: true,
});

export default function TestingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <GuestBanner />
      {children}
    </>
  );
}
