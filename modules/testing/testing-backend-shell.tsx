"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Activity, Bot, FileSignature, FlaskConical, Layers3, ScrollText, ShieldAlert } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useAuthStore } from "@/lib/stores/auth-store";
import { cn } from "@/lib/utils";
import { ProjectManifestDialog } from "./project-manifest-dialog";

const TESTING_SECTIONS = [
  { segment: "tests", label: "Tests", icon: FlaskConical },
  { segment: "suites", label: "Suites", icon: Layers3 },
  { segment: "runs", label: "Runs & reports", icon: ScrollText },
  { segment: "contracts", label: "Contracts", icon: FileSignature },
  { segment: "operations", label: "Operations", icon: Activity },
  { segment: "security", label: "Security", icon: ShieldAlert },
  { segment: "ai", label: "AI Runner", icon: Bot },
] as const;

export function TestingBackendShell({
  backendId,
  children,
}: {
  backendId: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const hydrated = useHydrated();
  const profiles = useAuthStore((state) => state.profiles);
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const profile = profiles[backendId];
  const activeSegment =
    TESTING_SECTIONS.find(({ segment }) => pathname.endsWith(`/${segment}`))
      ?.segment ?? "tests";

  useEffect(() => {
    if (hydrated && !profile) {
      router.replace(`/testing/${defaultProfileId}/${activeSegment}`);
    }
  }, [activeSegment, defaultProfileId, hydrated, profile, router]);

  return (
    <div className="mx-auto flex max-w-screen-2xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <header className="flex flex-col justify-between gap-4 border-b pb-6 lg:flex-row lg:items-end">
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Automated API testing
          </p>
          <h1 className="mt-1 truncate font-heading text-3xl font-semibold sm:text-4xl">
            {profile?.name ?? "Testing"}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Author deterministic tests, organize suites, execute endpoints, and
            investigate redacted reports without leaving the workbench.
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-end lg:w-auto">
          <ProjectManifestDialog backendId={backendId} disabled={!hydrated || !profile} />
          <div className="w-full lg:w-72">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">
              Backend
            </span>
            <Select
              value={profile ? backendId : defaultProfileId}
              onValueChange={(nextBackendId) =>
                router.push(`/testing/${nextBackendId}/${activeSegment}`)
              }
            >
              <SelectTrigger className="w-full" aria-label="Choose backend">
                <SelectValue placeholder="Choose a backend" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {Object.values(profiles).map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        </div>
      </header>

      <nav
        aria-label="Testing workspace"
        className="flex gap-1 overflow-x-auto rounded-xl border bg-card p-1"
      >
        {TESTING_SECTIONS.map(({ segment, label, icon: Icon }) => {
          const active = activeSegment === segment;
          return (
            <Link
              key={segment}
              href={`/testing/${backendId}/${segment}`}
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

      <main>{children}</main>
    </div>
  );
}
