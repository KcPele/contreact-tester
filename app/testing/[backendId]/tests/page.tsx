import { TestCaseManager } from "@/components/backend-tests/test-case-manager";
import { TestRunnerPanel } from "@/components/testing/test-runner-panel";

export default async function BackendTestsPage({
  params,
}: {
  params: Promise<{ backendId: string }>;
}) {
  const { backendId } = await params;
  return (
    <div className="flex flex-col gap-6">
      <TestRunnerPanel backendId={backendId} />
      <div id="test-authoring" className="rounded-xl border bg-card p-4 sm:p-5">
        <TestCaseManager backendId={backendId} />
      </div>
    </div>
  );
}
