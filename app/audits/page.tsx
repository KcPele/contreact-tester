import { AuditOverviewView } from "@/modules/audits/overview/audit-overview-view";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "Security audits",
  description:
    "Audit overview: scores, open findings by severity and quick actions for backend, frontend, spec and dependency audits.",
  path: "/audits", noIndex: true,
});

export default function AuditsPage() {
  return <AuditOverviewView />;
}
