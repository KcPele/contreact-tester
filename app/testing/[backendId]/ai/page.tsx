import { TestingPlaceholder } from "@/components/testing/testing-placeholder";

export default async function BackendAiPage({
  params,
}: {
  params: Promise<{ backendId: string }>;
}) {
  const { backendId } = await params;
  return <TestingPlaceholder kind="ai" backendId={backendId} />;
}
