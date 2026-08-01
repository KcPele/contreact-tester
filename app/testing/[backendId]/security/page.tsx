import { SecurityView } from "@/modules/testing/security/security-view";

export default async function BackendSecurityPage({
  params,
}: {
  params: Promise<{ backendId: string }>;
}) {
  const { backendId } = await params;
  return <SecurityView backendId={backendId} />;
}
