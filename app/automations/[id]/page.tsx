import { AutomationDetailView } from "@/modules/automations/detail/automation-detail-view";

export default async function AutomationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AutomationDetailView id={id} />;
}
