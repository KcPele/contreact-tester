import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo/site";

// The page is a client component, so its metadata lives in this layout.
export const metadata = pageMetadata({
  title: "Create an account",
  description: "Create a team or join an existing one to start auditing and testing your APIs.",
  path: "/signup",
});

export default function SignupLayout({ children }: { children: ReactNode }) {
  return children;
}
