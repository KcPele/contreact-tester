import { SuiteManager } from "@/components/backend-tests/test-suite-manager";

export default async function BackendSuitesPage({
  params,
}: {
  params: Promise<{ backendId: string }>;
}) {
  const { backendId } = await params;
  return <SuiteManager backendId={backendId} />;
}
