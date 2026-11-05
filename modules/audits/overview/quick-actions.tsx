import Link from "next/link";
import { FileCode2, Globe, PackageSearch, Radar, Workflow, type LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

const ACTIONS: Array<{ href: string; title: string; description: string; icon: LucideIcon }> = [
  { href: "/audits/backend", title: "Scan backend endpoints", description: "Auth bypass, CORS, injection, headers, secrets and more.", icon: Radar },
  { href: "/audits/frontend", title: "Audit a frontend", description: "Next.js, TanStack, React apps — CSP, bundles, leaks.", icon: Globe },
  { href: "/audits/spec", title: "Audit an OpenAPI spec", description: "Static contract review — no traffic sent.", icon: FileCode2 },
  { href: "/audits/dependencies", title: "Check dependencies", description: "Known CVEs in your lockfile via OSV.dev.", icon: PackageSearch },
  { href: "/automations", title: "Automate it", description: "Schedule audits or run them on every GitHub push.", icon: Workflow },
];

export function QuickActions() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {ACTIONS.map(({ href, title, description, icon: Icon }) => (
        <Link key={href} href={href} className="group">
          <Card className="h-full transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-brass/50">
            <CardContent className="flex gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-muted"><Icon className="size-4 text-brass" /></span>
              <div>
                <p className="font-medium">{title}</p>
                <p className="text-sm text-muted-foreground">{description}</p>
              </div>
            </CardContent>
          </Card>
        </Link>
      ))}
    </div>
  );
}
