import { SpecAuditView } from "@/modules/audits/spec-audit/spec-audit-view";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "OpenAPI spec audit",
  description:
    "Lint an OpenAPI or Swagger document for missing auth, unbounded inputs, credentials in URLs and undocumented responses.",
  path: "/audits/spec", noIndex: true,
});

export default function SpecAuditPage() {
  return <SpecAuditView />;
}
