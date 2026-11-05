import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo/site";

// The page is a client component, so its metadata lives in this layout.
export const metadata = pageMetadata({
  title: "Sign in",
  description: "Sign in to your team workspace to run API security audits, tests and automations.",
  path: "/login",
});

export default function LoginLayout({ children }: { children: ReactNode }) {
  return children;
}
