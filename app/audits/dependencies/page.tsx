import { DependencyAuditView } from "@/modules/audits/dependency-audit/dependency-audit-view";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "Dependency audit",
  description:
    "Check package-lock, pnpm-lock, yarn.lock or package.json against the OSV vulnerability database.",
  path: "/audits/dependencies", noIndex: true,
});

export default function DependenciesPage() {
  return <DependencyAuditView />;
}
