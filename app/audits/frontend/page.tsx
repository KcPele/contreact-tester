import { FrontendAuditView } from "@/modules/audits/frontend-audit/frontend-audit-view";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "Frontend audit",
  description:
    "Audit Next.js, TanStack Start, Remix, Nuxt, Astro and other web apps for CSP, security headers, exposed source maps, leaked client secrets and exposed files.",
  path: "/audits/frontend", noIndex: true,
});

export default function FrontendAuditPage() {
  return <FrontendAuditView />;
}
