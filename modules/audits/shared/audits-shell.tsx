"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileCode2, FileText, Globe, LayoutDashboard, PackageSearch, Radar } from "lucide-react";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { href: "/audits", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/audits/backend", label: "Backend scan", icon: Radar },
  { href: "/audits/frontend", label: "Frontend audit", icon: Globe },
  { href: "/audits/spec", label: "Spec audit", icon: FileCode2 },
  { href: "/audits/dependencies", label: "Dependencies", icon: PackageSearch },
  { href: "/audits/reports", label: "Reports", icon: FileText },
] as const;

/** Page frame and section navigation for /audits. */
export function AuditsShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="mx-auto flex max-w-screen-2xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <header className="border-b pb-6">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Security auditing</p>
        <h1 className="mt-1 font-heading text-3xl font-semibold sm:text-4xl">Audits</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Non-destructive security scans for your APIs and web apps, with graded reports you can export, compare and automate.
        </p>
      </header>
      <nav aria-label="Audit sections" className="flex gap-1 overflow-x-auto rounded-xl border bg-card p-1">
        {SECTIONS.map(({ href, label, icon: Icon, ...rest }) => {
          const active = "exact" in rest ? pathname === href : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                active && "bg-muted text-foreground"
              )}
            >
              <Icon className="size-4" /> {label}
            </Link>
          );
        })}
      </nav>
      <div>{children}</div>
    </div>
  );
}
