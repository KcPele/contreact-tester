import { TestingSuitesView } from "@/components/testing/testing-suites-view";

export default async function BackendSuitesPage({
  params,
}: {
  params: Promise<{ backendId: string }>;
}) {
  const { backendId } = await params;
  return <TestingSuitesView backendId={backendId} />;
}
