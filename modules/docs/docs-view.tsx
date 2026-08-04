import Link from "next/link";
import { ArrowRight, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DOC_SECTIONS } from "./content";

export function DocsView() {
  return (
    <div className="mx-auto max-w-screen-xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8 lg:py-12">
      <div className="flex flex-col gap-3 border-b pb-8">
        <p className="text-xs font-medium tracking-[0.25em] text-brass uppercase">
          Documentation
        </p>
        <h1 className="font-heading text-4xl font-semibold sm:text-5xl">
          How Contract Tester works
        </h1>
        <p className="max-w-2xl text-muted-foreground">
          From importing an ABI or OpenAPI document to contract writes,
          automated backend tests, reproducible reports, and reviewed AI
          assistance — every feature in the order you&apos;ll use it.
        </p>
      </div>

      <div className="grid gap-8 pt-8 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-12 lg:pt-10">
        {/*
          The section list is longer than a viewport, so the sticky rail caps its
          height and scrolls internally — otherwise the entries and the buttons
          below them sit past the fold with no way to reach them.
        */}
        <nav
          aria-label="Documentation sections"
          className="flex h-fit gap-2 overflow-x-auto pb-2 text-sm lg:sticky lg:top-24 lg:max-h-[calc(100vh-8rem)] lg:flex-col lg:overflow-y-auto lg:overscroll-contain lg:pr-2 lg:pb-0"
        >
          {DOC_SECTIONS.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className="shrink-0 rounded-md border bg-card px-3 py-2 text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground lg:border-0 lg:bg-transparent lg:px-0 lg:py-0"
            >
              {section.title}
            </a>
          ))}
          <div className="hidden flex-col gap-2 pt-2 lg:flex">
            <Button asChild>
              <Link href="/testing">
                Open Testing
                <FlaskConical data-icon="inline-end" />
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/dashboard">
                Open workbench
                <ArrowRight data-icon="inline-end" />
              </Link>
            </Button>
          </div>
        </nav>

        <div className="flex min-w-0 max-w-3xl flex-col gap-12 pb-16">
          {DOC_SECTIONS.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="flex scroll-mt-24 flex-col gap-4"
            >
              <h2 className="font-heading text-2xl font-semibold">
                {section.title}
              </h2>
              {section.paragraphs.map((paragraph, i) => (
                <p
                  key={i}
                  className="leading-relaxed text-muted-foreground"
                >
                  {paragraph}
                </p>
              ))}
              {section.bullets ? (
                <dl className="flex flex-col gap-2.5 border-l-2 border-brass/30 pl-4">
                  {section.bullets.map((bullet) => (
                    <div key={bullet.term} className="flex flex-col gap-0.5">
                      <dt className="font-mono text-sm font-medium">
                        {bullet.term}
                      </dt>
                      <dd className="text-sm leading-relaxed text-muted-foreground">
                        {bullet.text}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {section.code ? (
                <pre className="overflow-x-auto rounded-md bg-muted px-4 py-3 font-mono text-xs leading-relaxed">
                  {section.code}
                </pre>
              ) : null}
              {section.detailSlug ? (
                <div className="flex border-t pt-4">
                  <Button asChild variant="outline">
                    <Link
                      href={`/docs/${section.detailSlug}`}
                      aria-label={`Read more about ${section.title}`}
                    >
                      Read more
                      <ArrowRight data-icon="inline-end" />
                    </Link>
                  </Button>
                </div>
              ) : null}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
