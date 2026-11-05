import { BackendScanView } from "@/modules/audits/backend-scan/backend-scan-view";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "Backend security scan",
  description:
    "Scan API endpoints for missing security headers, CORS misconfiguration, auth bypass, injection, open redirects and sensitive data exposure.",
  path: "/audits/backend", noIndex: true,
});

export default function BackendScanPage() {
  return <BackendScanView />;
}
