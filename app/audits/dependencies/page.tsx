import { DependencyAuditView } from "@/modules/audits/dependency-audit/dependency-audit-view";

export const metadata = { title: "Dependencies · Audits" };

export default function DependenciesPage() {
  return <DependencyAuditView />;
}
