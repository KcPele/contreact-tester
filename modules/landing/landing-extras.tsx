import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EXPORT_FORMATS, EXPORTS_ICON as ExportsIcon, WORKBENCH } from "./content";

/** Export formats strip and the smart-contract workbench callout. */
export function LandingExtras() {
  return (
    <section className="grid grid-cols-1 gap-px border-y bg-border md:grid-cols-2">
      <div className="flex flex-col gap-4 bg-background p-6 sm:p-8">
        <ExportsIcon className="size-5 text-brass" />
        <h2 className="font-heading text-xl font-semibold">Reports your tools already read</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Hand a PDF to stakeholders, upload SARIF to GitHub code scanning, or feed JUnit to CI.
        </p>
        <div className="flex flex-wrap gap-2">
          {EXPORT_FORMATS.map((format) => (
            <Badge key={format} variant="outline">
              {format}
            </Badge>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-4 bg-background p-6 sm:p-8">
        <WORKBENCH.icon className="size-5 text-brass" />
        <h2 className="font-heading text-xl font-semibold">{WORKBENCH.title}</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">{WORKBENCH.description}</p>
        <div>
          <Button asChild variant="outline">
            <Link href={WORKBENCH.cta.href}>
              {WORKBENCH.cta.label}
              <ArrowRight data-icon="inline-end" />
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
