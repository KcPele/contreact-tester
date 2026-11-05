import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  DOC_DETAILS,
  getDocDetail,
  nextDocDetail,
} from "@/modules/docs/detail-content";
import { DocsDetailView } from "@/modules/docs/docs-detail-view";
import { pageMetadata } from "@/lib/seo/site";

type DocsDetailPageProps = {
  params: Promise<{ slug: string }>;
};

export const dynamicParams = false;

export function generateStaticParams() {
  return DOC_DETAILS.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({
  params,
}: DocsDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const detail = getDocDetail(slug);
  if (!detail) notFound();

  return pageMetadata({
    title: `${detail.title} · Docs`,
    description: detail.description,
    path: `/docs/${detail.slug}`,
  });
}

export default async function DocsDetailPage({ params }: DocsDetailPageProps) {
  const { slug } = await params;
  const detail = getDocDetail(slug);
  if (!detail) notFound();

  return <DocsDetailView detail={detail} nextDetail={nextDocDetail(slug)} />;
}
