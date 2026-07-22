import { TestingPlaceholder } from "@/components/testing/testing-placeholder";

export default async function BackendSuitesPage({
  params,
}: {
  params: Promise<{ backendId: string }>;
}) {
  const { backendId } = await params;
  return <TestingPlaceholder kind="suites" backendId={backendId} />;
}
