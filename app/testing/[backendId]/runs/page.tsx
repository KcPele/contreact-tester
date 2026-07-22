import { TestingRunsView } from "@/components/testing/testing-runs-view";

export default async function BackendRunsPage({
  params,
}: {
  params: Promise<{ backendId: string }>;
}) {
  const { backendId } = await params;
  return <TestingRunsView backendId={backendId} />;
}
