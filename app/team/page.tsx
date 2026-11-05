import { TeamPage } from "@/modules/team/team-page";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "Team",
  description:
    "Manage team members, roles and invitations.",
  path: "/team", noIndex: true,
});

export default function TeamRoute() {
  return <TeamPage />;
}
