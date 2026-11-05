import { ReportsIndexView } from "@/modules/audits/report/reports-index-view";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "Audit reports",
  description:
    "Saved audit reports with grades, OWASP coverage, comparisons and exports to PDF, HTML, SARIF, JUnit, CSV and Markdown.",
  path: "/audits/reports", noIndex: true,
});

export default function ReportsPage() {
  return <ReportsIndexView />;
}
