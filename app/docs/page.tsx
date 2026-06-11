import type { Metadata } from "next";
import { DocsView } from "@/components/docs/docs-view";

export const metadata: Metadata = {
  title: "Documentation — Contract Tester",
  description:
    "How to register contracts, wire backend signatures, and use floating panels, bindings and debug tools.",
};

export default function DocsPage() {
  return <DocsView />;
}
