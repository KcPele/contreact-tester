import { AutomationDetailView } from "@/modules/automations/detail/automation-detail-view";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "Automation",
  description: "Automation settings, GitHub trigger setup and run history.",
  path: "/automations",
  noIndex: true,
});


export default async function AutomationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AutomationDetailView id={id} />;
}
