import Link from "next/link";
import { FEATURES } from "./content";

export function LandingFeatures() {
  return (
    <section
      aria-label="Features"
      className="grid grid-cols-1 gap-px border-y bg-border sm:grid-cols-2 lg:grid-cols-3"
    >
      {FEATURES.map((feature) => (
        <Link
          key={feature.title}
          href={feature.href}
          className="group flex flex-col gap-3 bg-background p-6 transition-colors duration-200 hover:bg-card sm:p-8"
        >
          <feature.icon className="size-5 text-brass" />
          <h2 className="font-heading text-xl font-semibold group-hover:underline group-hover:underline-offset-4">
            {feature.title}
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">{feature.description}</p>
        </Link>
      ))}
    </section>
  );
}
