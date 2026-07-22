import { TestingBackendShell } from "@/modules/testing/testing-backend-shell";

export default async function BackendTestingLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ backendId: string }>;
}) {
  const { backendId } = await params;
  return (
    <TestingBackendShell backendId={backendId}>
      {children}
    </TestingBackendShell>
  );
}
