import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HERO } from "./content";

export function LandingHero() {
  return (
    <section className="flex flex-col items-center gap-6 px-2 pt-16 pb-14 text-center sm:gap-7 sm:border-x sm:border-dashed sm:px-8 sm:pt-24 sm:pb-20">
      <p className="animate-in fade-in slide-in-from-bottom-2 text-xs font-medium tracking-[0.3em] text-brass uppercase duration-500">
        {HERO.eyebrow}
      </p>
      <h1 className="animate-in fade-in slide-in-from-bottom-3 max-w-3xl font-heading text-4xl leading-[1.08] font-semibold duration-700 sm:text-5xl lg:text-6xl">
        {HERO.title}
      </h1>
      <p className="animate-in fade-in slide-in-from-bottom-3 max-w-2xl text-base text-muted-foreground duration-700 sm:text-lg">
        {HERO.description}
      </p>
      <div className="animate-in fade-in slide-in-from-bottom-4 flex w-full flex-col items-stretch gap-3 duration-700 sm:w-auto sm:flex-row sm:items-center">
        <Button asChild size="lg">
          <Link href={HERO.primary.href}>
            {HERO.primary.label}
            <ArrowRight data-icon="inline-end" />
          </Link>
        </Button>
        <Button asChild variant="outline" size="lg">
          <Link href={HERO.secondary.href}>{HERO.secondary.label}</Link>
        </Button>
      </div>
    </section>
  );
}
