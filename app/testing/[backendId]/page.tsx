import { redirect } from "next/navigation";

export default async function BackendTestingPage({
  params,
}: {
  params: Promise<{ backendId: string }>;
}) {
  const { backendId } = await params;
  redirect(`/testing/${backendId}/tests`);
}
