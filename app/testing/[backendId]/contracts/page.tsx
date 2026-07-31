import { ApiContractsView } from "@/modules/testing/contracts/api-contracts-view";

export default async function BackendContractsPage({
  params,
}: {
  params: Promise<{ backendId: string }>;
}) {
  const { backendId } = await params;
  return <ApiContractsView backendId={backendId} />;
}
