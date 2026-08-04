import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpenText } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DocDetail } from "./detail-types";

function DetailSection({ section }: { section: DocDetail["sections"][number] }) {
  return (
    <section id={section.id} className="flex scroll-mt-24 flex-col gap-4">
      <h2 className="font-heading text-2xl font-semibold">{section.title}</h2>

      {section.paragraphs?.map((paragraph) => (
        <p key={paragraph} className="leading-relaxed text-muted-foreground">
          {paragraph}
        </p>
      ))}

      {section.steps ? (
        <ol className="flex list-decimal flex-col gap-3 pl-5 text-sm leading-relaxed marker:font-mono marker:text-brass">
          {section.steps.map((step) => <li key={step} className="pl-2">{step}</li>)}
        </ol>
      ) : null}

      {section.items ? (
        <dl className="grid gap-3 sm:grid-cols-2">
          {section.items.map((item) => (
            <div key={item.term} className="flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-4">
              <dt className="break-words font-mono text-sm font-medium">{item.term}</dt>
              <dd className="text-sm leading-relaxed text-muted-foreground">{item.text}</dd>
              {item.config ? (
                <dd className="border-t pt-2 text-xs leading-relaxed text-muted-foreground">
                  <span className="font-medium text-foreground">Configure:</span> {item.config}
                </dd>
              ) : null}
              {item.example ? (
                <dd className="text-xs leading-relaxed text-muted-foreground">
                  <span className="font-medium text-foreground">Example:</span> {item.example}
                </dd>
              ) : null}
            </div>
          ))}
        </dl>
      ) : null}

      {section.table ? (
        // Scrolls inside its own container: a wide reference table must never
        // make the whole page scroll sideways on a phone.
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[32rem] border-collapse text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left">
                {section.table.columns.map((column) => (
                  <th key={column} className="px-4 py-2 font-medium">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {section.table.rows.map((row) => (
                <tr key={row.join("|")} className="border-b last:border-b-0">
                  {row.map((cell, index) => (
                    <td
                      key={`${row[0]}-${index}`}
                      className={
                        index === 0
                          ? "px-4 py-2 font-mono text-xs"
                          : "px-4 py-2 text-muted-foreground"
                      }
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {section.code ? (
        <pre className="overflow-x-auto rounded-md bg-muted px-4 py-3 font-mono text-xs leading-relaxed">
          {section.code}
        </pre>
      ) : null}

      {section.note ? (
        <aside className="rounded-lg border border-brass/30 bg-brass/5 px-4 py-3 text-sm leading-relaxed">
          <span className="font-medium">Keep in mind:</span>{" "}{section.note}
        </aside>
      ) : null}
    </section>
  );
}

export function DocsDetailView({
  detail,
  nextDetail,
}: {
  detail: DocDetail;
  nextDetail?: DocDetail;
}) {
  return (
    <div className="mx-auto max-w-screen-xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8 lg:py-12">
      <div className="flex flex-col gap-5 border-b pb-8">
        <Link
          href={`/docs#${detail.overviewSectionId}`}
          className="flex w-fit items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Documentation summary
        </Link>
        <div className="flex items-center gap-2 text-xs font-medium tracking-[0.2em] text-brass uppercase">
          <BookOpenText className="size-4" />
          Detailed guide
        </div>
        <h1 className="max-w-4xl font-heading text-4xl font-semibold sm:text-5xl">
          {detail.title}
        </h1>
        <p className="max-w-3xl text-lg leading-relaxed text-muted-foreground">
          {detail.description}
        </p>
      </div>

      <div className="grid gap-8 pt-8 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-12 lg:pt-10">
        <nav
          aria-label={`${detail.title} sections`}
          className="flex h-fit gap-2 overflow-x-auto pb-2 text-sm lg:sticky lg:top-24 lg:max-h-[calc(100vh-8rem)] lg:flex-col lg:overflow-y-auto lg:overscroll-contain lg:pr-2 lg:pb-0"
        >
          {detail.sections.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className="shrink-0 rounded-md border bg-card px-3 py-2 text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground lg:border-0 lg:bg-transparent lg:px-0 lg:py-0"
            >
              {section.title}
            </a>
          ))}
        </nav>

        <article className="flex min-w-0 max-w-4xl flex-col gap-12 pb-16">
          <div className="flex flex-col gap-4 border-l-2 border-brass/30 pl-4">
            {detail.intro.map((paragraph) => (
              <p key={paragraph} className="leading-relaxed text-muted-foreground">{paragraph}</p>
            ))}
          </div>

          {detail.sections.map((section) => (
            <DetailSection key={section.id} section={section} />
          ))}

          <nav aria-label="Detailed documentation navigation" className="flex flex-col gap-3 border-t pt-6 sm:flex-row sm:items-center sm:justify-between">
            <Button asChild variant="outline">
              <Link href={`/docs#${detail.overviewSectionId}`}>
                <ArrowLeft data-icon="inline-start" />
                Back to summary
              </Link>
            </Button>
            {nextDetail ? (
              <Button asChild>
                <Link href={`/docs/${nextDetail.slug}`}>
                  Next: {nextDetail.title}
                  <ArrowRight data-icon="inline-end" />
                </Link>
              </Button>
            ) : null}
          </nav>
        </article>
      </div>
    </div>
  );
}
