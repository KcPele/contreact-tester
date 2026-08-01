import { OperationsView } from "@/modules/testing/operations/operations-view";

export default async function BackendOperationsPage({
  params,
}: {
  params: Promise<{ backendId: string }>;
}) {
  const { backendId } = await params;
  return <OperationsView backendId={backendId} />;
}
