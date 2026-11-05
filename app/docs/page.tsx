import { DocsView } from "@/modules/docs/docs-view";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "Documentation",
  description:
    "Guides for API security audits, backend scans, OpenAPI, Postman and HAR import, automated tests, automations, GitHub triggers and smart-contract testing.",
  path: "/docs",
});

export default function DocsPage() {
  return <DocsView />;
}
