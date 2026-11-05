import { StoredReportView } from "@/modules/audits/report/stored-report-view";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "Audit report",
  description: "Audit findings, grade, OWASP coverage and exports.",
  path: "/audits/reports",
  noIndex: true,
});


export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StoredReportView id={id} />;
}
