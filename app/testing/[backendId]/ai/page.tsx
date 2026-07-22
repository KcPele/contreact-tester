import { AiRunnerSettings } from "@/components/testing/ai/ai-runner-settings";

export default async function BackendAiPage({
  params,
}: {
  params: Promise<{ backendId: string }>;
}) {
  const { backendId } = await params;
  return <AiRunnerSettings backendId={backendId} />;
}
