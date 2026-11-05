import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { STEPS } from "./content";

export function LandingSteps() {
  return (
    <section
      id="how-it-works"
      className="flex scroll-mt-20 flex-col gap-10 px-2 py-16 sm:border-x sm:border-dashed sm:px-8 sm:py-20"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="text-xs font-medium tracking-[0.3em] text-brass uppercase">How it works</p>
        <h2 className="font-heading text-3xl font-semibold sm:text-4xl">
          From spec to always-on checks in four moves
        </h2>
      </div>
      <ol className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
        {STEPS.map((step, i) => (
          <li key={step.title} className="flex flex-col gap-2">
            <span className="font-heading text-5xl text-brass/50">
              {String(i + 1).padStart(2, "0")}
            </span>
            <h3 className="font-heading text-lg font-semibold">{step.title}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{step.description}</p>
          </li>
        ))}
      </ol>
      <div className="flex justify-center pt-2">
        <Button asChild variant="secondary" size="lg">
          <Link href="/backends">
            Connect your first backend
            <ArrowRight data-icon="inline-end" />
          </Link>
        </Button>
      </div>
    </section>
  );
}
