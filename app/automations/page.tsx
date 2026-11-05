import { AutomationsView } from "@/modules/automations/automations-view";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "Automations",
  description:
    "Schedule security scans, uptime, SSL expiry, header watches, test suites and audits, or run them on every GitHub push.",
  path: "/automations", noIndex: true,
});

export default function AutomationsPage() {
  return <AutomationsView />;
}
